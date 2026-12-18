<?php

declare(strict_types=1);

namespace Gestnota;

/** A API não respondeu (rede, tempo esgotado). Na emissão, repita com a mesma chave: a nota nunca sai em dobro. */
class ErroConexao extends ErroGestnota
{
    public function __construct(string $mensagem)
    {
        parent::__construct($mensagem, 0, 'sem_conexao');
    }
}
