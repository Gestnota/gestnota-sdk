<?php

declare(strict_types=1);

namespace Gestnota;

/** @internal Fala com a API: cabeçalhos, novas tentativas e erros. Use a classe Gestnota. */
final class Conexao
{
    private const REPETIR_EM = [429, 500, 502, 503, 504];
    /** Quando a API pede uma espera maior que esta, o SDK devolve o erro em vez de segurar o seu sistema. */
    private const ESPERA_MAXIMA_S = 30;

    private readonly string $url;

    public function __construct(
        #[\SensitiveParameter] private readonly string $token,
        string $url,
        private readonly float $tempoLimite,
        private readonly int $tentativas,
    ) {
        $partes = parse_url($url);
        $local = in_array($partes['host'] ?? '', ['localhost', '127.0.0.1', '[::1]'], true);
        if (($partes['scheme'] ?? '') !== 'https' && !($local && ($partes['scheme'] ?? '') === 'http')) {
            throw new \InvalidArgumentException('Use um endereço https: o token vai em todo pedido.');
        }
        $this->url = rtrim($url, '/');
    }

    /** O token não aparece em var_dump, print_r nem no log de erro. */
    public function __debugInfo(): array
    {
        return ['url' => $this->url, 'token' => '(oculto)'];
    }

    /**
     * `repetir`: só nos pedidos em que repetir não muda nada (consulta, simulação e emissão, que leva a chave).
     * Cancelar e cadastrar não repetem sozinhos: quem chamou decide depois de consultar.
     *
     * @param array<string, string> $cabecalhos
     * @return mixed o conteúdo de "data", ou o arquivo em texto binário quando `bruto`
     */
    public function pedir(string $metodo, string $rota, mixed $corpo = null, array $consulta = [], array $cabecalhos = [], bool $repetir = false, ?float $tempoLimite = null, bool $bruto = false): mixed
    {
        $consulta = array_filter($consulta, static fn ($v) => $v !== null && $v !== '');
        $endereco = $this->url . $rota . ($consulta ? '?' . http_build_query($consulta) : '');
        $json = $corpo === null ? null : json_encode($corpo, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_PRESERVE_ZERO_FRACTION);
        $tempoLimite ??= $this->tempoLimite;

        for ($tentativa = 1; ; $tentativa++) {
            try {
                return $this->umaVez($metodo, $endereco, $json, $cabecalhos, $tempoLimite, $bruto);
            } catch (ErroGestnota $erro) {
                $passageiro = $erro instanceof ErroConexao || in_array($erro->status, self::REPETIR_EM, true);
                if (!$repetir || !$passageiro || $tentativa >= $this->tentativas || ($erro->esperar ?? 0) > self::ESPERA_MAXIMA_S) {
                    throw $erro;
                }
                $espera = $erro->esperar !== null ? $erro->esperar * 1000 : 400 * 2 ** ($tentativa - 1) + random_int(0, 200);
                usleep($espera * 1000);
            }
        }
    }

    private function umaVez(string $metodo, string $endereco, ?string $json, array $cabecalhos, float $tempoLimite, bool $bruto): mixed
    {
        $linhas = ['Authorization: Bearer ' . $this->token, 'Accept: ' . ($bruto ? '*/*' : 'application/json')];
        if ($json !== null) {
            $linhas[] = 'Content-Type: application/json';
        }
        foreach ($cabecalhos as $nome => $valor) {
            $linhas[] = "{$nome}: {$valor}";
        }
        $esperar = null;
        $curl = curl_init($endereco);
        curl_setopt_array($curl, [
            CURLOPT_CUSTOMREQUEST => $metodo,
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_FOLLOWLOCATION => false, // redirecionar levaria o token e trocaria POST por GET
            CURLOPT_TIMEOUT_MS => (int) round($tempoLimite * 1000),
            CURLOPT_CONNECTTIMEOUT_MS => (int) round(min($tempoLimite, 10) * 1000),
            CURLOPT_NOSIGNAL => true,
            CURLOPT_HTTPHEADER => $linhas,
            CURLOPT_USERAGENT => 'gestnota-php/' . Gestnota::VERSAO . ' php/' . PHP_VERSION,
            CURLOPT_HEADERFUNCTION => static function ($_, string $linha) use (&$esperar): int {
                if (preg_match('/^retry-after:\s*(\d+)\s*$/i', $linha, $m) && (int) $m[1] > 0) {
                    $esperar = (int) $m[1];
                }
                return strlen($linha);
            },
        ]);
        if ($json !== null) {
            curl_setopt($curl, CURLOPT_POSTFIELDS, $json);
        }
        $resposta = curl_exec($curl);
        $falha = curl_errno($curl);
        $motivo = curl_error($curl);
        $status = (int) curl_getinfo($curl, CURLINFO_RESPONSE_CODE);

        if ($falha === CURLE_OPERATION_TIMEDOUT) {
            throw new ErroConexao("A API não respondeu em {$tempoLimite} s.");
        }
        if ($falha !== 0 || !is_string($resposta)) {
            throw new ErroConexao("Não foi possível falar com a API da Gestnota ({$motivo}).");
        }
        if ($status < 200 || $status > 299) {
            throw self::erroDaResposta($status, $resposta, $esperar);
        }
        return $bruto ? $resposta : (json_decode($resposta, true, 512, JSON_THROW_ON_ERROR)['data'] ?? null);
    }

    private static function erroDaResposta(int $status, string $resposta, ?int $esperar): ErroGestnota
    {
        $corpo = json_decode($resposta, true);
        $corpo = is_array($corpo) ? $corpo : [];
        $detalhes = is_array($corpo['detalhes'] ?? null) ? array_values($corpo['detalhes']) : [];
        $partes = [$corpo['message'] ?? "A API respondeu HTTP {$status}."];
        foreach ($detalhes as $d) {
            $texto = $d['mensagem'] ?? $d['descricao'] ?? '';
            $partes[] = isset($d['campo']) ? "{$d['campo']}: {$texto}" : $texto;
        }
        return new ErroGestnota(trim(implode(' ', $partes)), $status, $corpo['error'] ?? "http_{$status}", $detalhes, $esperar);
    }
}
