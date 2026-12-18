<?php

declare(strict_types=1);

namespace Gestnota;

/** Erro respondido pela API: status HTTP, código (ex.: "pedido_invalido") e os campos com problema. */
class ErroGestnota extends \RuntimeException
{
    /**
     * @param list<array{campo?: string, mensagem?: string, codigo?: string, descricao?: string}> $detalhes
     * @param int|null $esperar segundos que a API pediu para esperar antes de repetir (só no 429)
     */
    public function __construct(
        string $mensagem,
        public readonly int $status = 0,
        public readonly string $codigo = 'erro',
        public readonly array $detalhes = [],
        public readonly ?int $esperar = null,
        ?\Throwable $anterior = null,
    ) {
        parent::__construct($mensagem, $status, $anterior);
    }
}
