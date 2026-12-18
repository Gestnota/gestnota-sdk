<?php

declare(strict_types=1);

namespace Gestnota;

/**
 * Cliente da API de NFS-e da Gestnota. PHP 8.1 ou mais novo, só com a extensão cURL.
 * Os nomes dos campos são os mesmos da API: o que está na documentação vale aqui.
 */
final class Gestnota
{
    public const VERSAO = '0.1.0';
    public const URL_PADRAO = 'https://api-nfe.gestnota.com.br/v1';

    public readonly Notas $notas;
    public readonly Empresas $empresas;
    private readonly Conexao $conexao;

    /**
     * @param string|null $token token da integração (padrão: variável GESTNOTA_TOKEN)
     * @param string|null $url endereço da API (padrão: variável GESTNOTA_URL ou o endereço oficial)
     * @param float $tempoLimite segundos
     * @param int $tentativas quantas vezes tentar os pedidos que podem ser repetidos sem risco
     */
    public function __construct(#[\SensitiveParameter] ?string $token = null, ?string $url = null, float $tempoLimite = 30, int $tentativas = 3)
    {
        $token = trim($token ?? (getenv('GESTNOTA_TOKEN') ?: ''));
        if ($token === '') {
            throw new \InvalidArgumentException('Informe o token da integração (ou a variável GESTNOTA_TOKEN).');
        }
        $this->conexao = new Conexao($token, $url ?? (getenv('GESTNOTA_URL') ?: self::URL_PADRAO), $tempoLimite, max(1, $tentativas));
        $this->notas = new Notas($this->conexao);
        $this->empresas = new Empresas($this->conexao);
    }

    /** Plano da conta e quantas notas já foram emitidas no mês. */
    public function conta(): array
    {
        return $this->conexao->pedir('GET', '/conta', repetir: true);
    }

    /**
     * Lê o .pfx no formato que a API recebe.
     *
     * @return array{arquivo: string, senha: string}
     */
    public static function certificado(string $caminho, #[\SensitiveParameter] string $senha): array
    {
        $conteudo = is_file($caminho) ? file_get_contents($caminho) : false;
        if ($conteudo === false) {
            throw new \InvalidArgumentException("Não foi possível ler o certificado em {$caminho}.");
        }
        return ['arquivo' => base64_encode($conteudo), 'senha' => $senha];
    }

    /**
     * Confere a assinatura de um aviso (webhook) e devolve ['evento' => ..., 'nota' => [...]].
     *
     * @param string $corpo o que chegou, sem passar por json_decode: file_get_contents('php://input')
     * @param string|null $assinatura cabeçalho X-Notas-Assinatura: $_SERVER['HTTP_X_NOTAS_ASSINATURA'] ?? null
     * @param string $segredo segredo dos avisos da sua integração
     */
    public static function lerAviso(string $corpo, ?string $assinatura, #[\SensitiveParameter] string $segredo): array
    {
        if ($segredo === '') {
            throw new \InvalidArgumentException('Informe o segredo dos avisos da sua integração.');
        }
        if (!hash_equals('sha256=' . hash_hmac('sha256', $corpo, $segredo), (string) $assinatura)) {
            throw new ErroAssinatura();
        }
        return json_decode($corpo, true, 512, JSON_THROW_ON_ERROR);
    }
}
