<?php

declare(strict_types=1);

namespace Gestnota;

/** O aviso não foi assinado com o seu segredo: não confie no conteúdo. */
class ErroAssinatura extends ErroGestnota
{
    public function __construct()
    {
        parent::__construct('A assinatura do aviso não confere.', 0, 'assinatura_invalida');
    }
}
