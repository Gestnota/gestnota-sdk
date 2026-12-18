from __future__ import annotations

import hashlib
import hmac
import json
from typing import Any, Optional, Union

from .erros import ErroAssinatura


def ler_aviso(corpo: Union[str, bytes], assinatura: Optional[str], segredo: str) -> dict[str, Any]:
    """Confere a assinatura de um aviso (webhook) e devolve ``{"evento": ..., "nota": {...}}``.

    ``corpo`` é o que chegou, sem passar por ``json.loads`` (Flask: ``request.get_data()``; Django: ``request.body``).
    ``assinatura`` é o cabeçalho ``X-Notas-Assinatura``. ``segredo`` é o dos avisos da sua integração.
    """
    if not isinstance(corpo, (str, bytes, bytearray)):
        raise TypeError("Passe o corpo do aviso como chegou (bytes ou texto), antes do json.loads.")
    if not segredo:
        raise ValueError("Informe o segredo dos avisos da sua integração.")
    bruto = corpo.encode("utf-8") if isinstance(corpo, str) else bytes(corpo)
    esperada = "sha256=" + hmac.new(segredo.encode("utf-8"), bruto, hashlib.sha256).hexdigest()
    if not hmac.compare_digest(esperada.encode(), str(assinatura or "").encode("utf-8")):
        raise ErroAssinatura()
    return json.loads(bruto)
