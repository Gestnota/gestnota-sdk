<?php

declare(strict_types=1);

namespace Gestnota;

/** Cadastro das empresas dos seus clientes. Precisa de um token com a permissão de cadastrar empresas. */
final class Empresas
{
    /** @internal */
    public function __construct(private readonly Conexao $conexao)
    {
    }

    /** @return list<array<string, mixed>> */
    public function listar(): array
    {
        return $this->conexao->pedir('GET', '/empresas', repetir: true);
    }

    public function consultar(string $cnpj): array
    {
        return $this->conexao->pedir('GET', self::rota($cnpj), repetir: true);
    }

    /** Cadastra com certificado e serviços, tudo ou nada. Para o certificado, use Gestnota::certificado(). */
    public function cadastrar(#[\SensitiveParameter] array $dados): array
    {
        return $this->conexao->pedir('POST', '/empresas', $dados);
    }

    /** Muda só os campos enviados. ['ambiente' => 'producao'] passa a emitir notas de verdade. */
    public function alterar(string $cnpj, array $dados): array
    {
        return $this->conexao->pedir('PATCH', self::rota($cnpj), $dados);
    }

    /** @param array{arquivo: string, senha: string} $certificado */
    public function trocarCertificado(string $cnpj, #[\SensitiveParameter] array $certificado): array
    {
        return $this->conexao->pedir('PUT', self::rota($cnpj) . '/certificado', $certificado);
    }

    /** Cria o serviço ou troca o cadastro inteiro dele. */
    public function gravarServico(string $cnpj, string $apelido, array $servico): array
    {
        return $this->conexao->pedir('PUT', self::rota($cnpj) . '/servicos/' . rawurlencode($apelido), $servico);
    }

    public function removerServico(string $cnpj, string $apelido): array
    {
        return $this->conexao->pedir('DELETE', self::rota($cnpj) . '/servicos/' . rawurlencode($apelido));
    }

    /** Código gerado no portal da prefeitura, nas cidades que exigem. null apaga. */
    public function gravarTokenPrefeitura(string $cnpj, #[\SensitiveParameter] ?string $token): array
    {
        return $this->conexao->pedir('PUT', self::rota($cnpj) . '/token-prefeitura', ['token' => $token]);
    }

    private static function rota(string $cnpj): string
    {
        return '/empresas/' . rawurlencode(preg_replace('/[.\-\/\s]/', '', $cnpj));
    }
}
