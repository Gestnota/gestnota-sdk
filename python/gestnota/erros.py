from __future__ import annotations

from typing import Any, Optional


class ErroGestnota(Exception):
    """Erro respondido pela API.

    ``status`` é o HTTP, ``codigo`` é o nome do erro (ex.: "pedido_invalido"), ``detalhes`` é a lista de campos com
    problema e ``esperar`` é quantos segundos a API pediu para esperar antes de repetir (só no 429).
    """

    def __init__(self, mensagem: str, *, status: int = 0, codigo: str = "erro", detalhes: Optional[list[dict[str, Any]]] = None, esperar: Optional[int] = None) -> None:
        super().__init__(mensagem)
        self.mensagem = mensagem
        self.status = status
        self.codigo = codigo
        self.detalhes = detalhes or []
        self.esperar = esperar


class ErroConexao(ErroGestnota):
    """A API não respondeu (rede, tempo esgotado). Na emissão, repita com a mesma chave: a nota nunca sai em dobro."""

    def __init__(self, mensagem: str) -> None:
        super().__init__(mensagem, codigo="sem_conexao")


class ErroAssinatura(ErroGestnota):
    """O aviso não foi assinado com o seu segredo: não confie no conteúdo."""

    def __init__(self) -> None:
        super().__init__("A assinatura do aviso não confere.", codigo="assinatura_invalida")
