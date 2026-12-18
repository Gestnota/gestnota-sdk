<?php

declare(strict_types=1);

namespace Gestnota;

final class Notas
{
    /** @internal */
    public function __construct(private readonly Conexao $conexao)
    {
    }

    /**
     * Emite a nota. Confira sempre $nota['status']: recusa do governo não é exceção.
     *
     * @param array<string, mixed> $pedido os campos de POST /v1/notas
     * @param string $chave identifica o pedido no seu sistema (ex.: "pagamento-8412"): repetir com a mesma chave devolve a
     *                      mesma nota. Use o número do pagamento, não um valor sorteado na hora.
     * @param bool $aguardar espera até 25 s pela autorização
     */
    public function emitir(array $pedido, string $chave, bool $aguardar = false): array
    {
        $chave = trim($chave);
        if (!preg_match('/^[\x20-\x7e]{1,100}$/D', $chave)) {
            throw new \InvalidArgumentException('Informe a chave do pedido (ex.: "pagamento-123"), até 100 caracteres, sem acento. É ela que impede a nota em dobro: use o número do pagamento, não um valor sorteado na hora.');
        }
        return $this->conexao->pedir(
            'POST',
            '/notas',
            $pedido,
            consulta: $aguardar ? ['aguardar' => 1] : [],
            cabecalhos: ['Idempotency-Key' => $chave],
            repetir: true,
            tempoLimite: $aguardar ? 45 : null,
        );
    }

    /** Confere o pedido e mostra o que sairia, sem emitir nada. $pedido['empresa'] pode ser o cadastro inteiro, sem certificado. */
    public function simular(array $pedido): array
    {
        return $this->conexao->pedir('POST', '/notas/simular', $pedido, repetir: true);
    }

    public function consultar(string $id): array
    {
        return $this->conexao->pedir('GET', '/notas/' . rawurlencode($id), repetir: true);
    }

    /**
     * Notas mais recentes primeiro.
     *
     * @return list<array<string, mixed>>
     */
    public function listar(?string $referencia = null, ?string $status = null, ?int $limite = null): array
    {
        return $this->conexao->pedir('GET', '/notas', consulta: ['referencia' => $referencia, 'status' => $status, 'limite' => $limite], repetir: true);
    }

    /** Consulta até a nota sair da fila ou o tempo acabar ($ate, em segundos). Se acabar, devolve a nota como está. */
    public function esperar(string $id, float $ate = 60, float $intervalo = 2): array
    {
        $fim = microtime(true) + $ate;
        while (true) {
            $nota = $this->consultar($id);
            if (!$nota['em_andamento'] || microtime(true) + $intervalo > $fim) {
                return $nota;
            }
            usleep((int) ($intervalo * 1_000_000));
        }
    }

    /** XML autorizado. É o documento fiscal: guarde. */
    public function xml(string $id): string
    {
        return $this->conexao->pedir('GET', '/notas/' . rawurlencode($id) . '/xml', repetir: true, bruto: true);
    }

    /** PDF da nota (conteúdo do arquivo). */
    public function pdf(string $id): string
    {
        return $this->conexao->pedir('GET', '/notas/' . rawurlencode($id) . '/pdf', repetir: true, bruto: true);
    }

    /**
     * @param string $codigo "1" erro na emissão, "2" serviço não prestado, "9" outros
     * @param string $motivo 15 caracteres ou mais
     */
    public function cancelar(string $id, string $codigo, string $motivo): array
    {
        return $this->conexao->pedir('POST', '/notas/' . rawurlencode($id) . '/cancelar', ['codigo' => $codigo, 'motivo' => $motivo], tempoLimite: 45);
    }

    /** Manda de novo uma nota rejeitada ou com erro, depois de corrigir o cadastro. */
    public function reenviar(string $id): array
    {
        return $this->conexao->pedir('POST', '/notas/' . rawurlencode($id) . '/reenviar');
    }
}
