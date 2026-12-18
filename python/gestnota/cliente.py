from __future__ import annotations

import base64
import datetime
import http.client
import json
import os
import platform
import random
import re
import time
import urllib.error
import urllib.parse
import urllib.request
from decimal import Decimal
from typing import Any, Mapping, Optional, Union

from ._versao import VERSAO
from .erros import ErroConexao, ErroGestnota

URL_PADRAO = "https://api-nfe.gestnota.com.br/v1"
_REPETIR_EM = {429, 500, 502, 503, 504}
# Quando a API pede uma espera maior que esta, o SDK devolve o erro em vez de segurar o seu sistema.
_ESPERA_MAXIMA_S = 30


class _SemRedirecionar(urllib.request.HTTPRedirectHandler):
    """Redirecionar levaria o token para outro endereço e trocaria POST por GET."""

    def redirect_request(self, *args: Any, **kwargs: Any) -> None:
        return None


def _para_json(valor: Any) -> Any:
    if isinstance(valor, Decimal):
        return format(valor, "f")
    if isinstance(valor, (datetime.date, datetime.datetime)):
        return valor.isoformat()[:10]
    raise TypeError(f"{type(valor).__name__} não vai em JSON")


def certificado(arquivo: Union[str, "os.PathLike[str]", bytes], senha: str) -> dict[str, str]:
    """Lê o .pfx (caminho ou conteúdo) no formato que a API recebe."""
    if isinstance(arquivo, (bytes, bytearray)):
        conteudo = bytes(arquivo)
    else:
        with open(arquivo, "rb") as f:
            conteudo = f.read()
    return {"arquivo": base64.b64encode(conteudo).decode("ascii"), "senha": senha}


class _Conexao:
    def __init__(self, token: str, url: str, tempo_limite: float, tentativas: int) -> None:
        partes = urllib.parse.urlsplit(url)
        local = partes.hostname in ("localhost", "127.0.0.1", "::1")
        if partes.scheme != "https" and not (local and partes.scheme == "http"):
            raise ValueError("Use um endereço https: o token vai em todo pedido.")
        self.__token = token
        self._url = url.rstrip("/")
        self._tempo_limite = tempo_limite
        self._tentativas = max(1, tentativas)
        self._abridor = urllib.request.build_opener(_SemRedirecionar())

    def __repr__(self) -> str:
        return f"<Conexao {self._url}>"

    def pedir(
        self,
        metodo: str,
        rota: str,
        corpo: Any = None,
        *,
        consulta: Optional[Mapping[str, Any]] = None,
        cabecalhos: Optional[Mapping[str, str]] = None,
        repetir: bool = False,
        tempo_limite: Optional[float] = None,
        bruto: bool = False,
    ) -> Any:
        """``repetir``: só nos pedidos em que repetir não muda nada (consulta, simulação e emissão, que leva a chave).

        Cancelar e cadastrar não repetem sozinhos: quem chamou decide depois de consultar.
        """
        filtros = {c: v for c, v in (consulta or {}).items() if v not in (None, "")}
        endereco = self._url + rota + ("?" + urllib.parse.urlencode(filtros) if filtros else "")
        dados = None if corpo is None else json.dumps(corpo, ensure_ascii=False, allow_nan=False, default=_para_json).encode("utf-8")
        tentativa = 0
        while True:
            tentativa += 1
            try:
                return self._uma_vez(metodo, endereco, dados, cabecalhos or {}, tempo_limite or self._tempo_limite, bruto)
            except ErroGestnota as erro:
                passageiro = isinstance(erro, ErroConexao) or erro.status in _REPETIR_EM
                if not repetir or not passageiro or tentativa >= self._tentativas or (erro.esperar or 0) > _ESPERA_MAXIMA_S:
                    raise
                espera = erro.esperar if erro.esperar is not None else 0.4 * 2 ** (tentativa - 1) + random.random() * 0.2
            time.sleep(espera)

    def _uma_vez(self, metodo: str, endereco: str, dados: Optional[bytes], cabecalhos: Mapping[str, str], tempo_limite: float, bruto: bool) -> Any:
        todos = {
            "Authorization": f"Bearer {self.__token}",
            "Accept": "*/*" if bruto else "application/json",
            "User-Agent": f"gestnota-python/{VERSAO} python/{platform.python_version()}",
            **({} if dados is None else {"Content-Type": "application/json"}),
            **cabecalhos,
        }
        pedido = urllib.request.Request(endereco, data=dados, headers=todos, method=metodo)
        try:
            with self._abridor.open(pedido, timeout=tempo_limite) as r:
                conteudo = r.read()
        except urllib.error.HTTPError as e:
            try:
                resposta = e.read()
            except (OSError, http.client.HTTPException):
                resposta = b""
            raise _erro_da_resposta(e.code, resposta, e.headers.get("Retry-After")) from None
        except (OSError, http.client.HTTPException) as e:
            motivo = getattr(e, "reason", e)
            if isinstance(motivo, TimeoutError) or "timed out" in str(motivo):
                raise ErroConexao(f"A API não respondeu em {tempo_limite:g} s.") from e
            raise ErroConexao(f"Não foi possível falar com a API da Gestnota ({motivo}).") from e
        return conteudo if bruto else json.loads(conteudo)["data"]


def _erro_da_resposta(status: int, resposta: bytes, retry_after: Optional[str]) -> ErroGestnota:
    try:
        corpo = json.loads(resposta)
    except ValueError:
        corpo = None
    corpo = corpo if isinstance(corpo, dict) else {}
    detalhes = corpo["detalhes"] if isinstance(corpo.get("detalhes"), list) else []
    partes = [corpo.get("message") or f"A API respondeu HTTP {status}."]
    for d in detalhes:
        texto = d.get("mensagem") or d.get("descricao") or ""
        partes.append(f"{d['campo']}: {texto}" if d.get("campo") else texto)
    esperar = int(retry_after) if retry_after and retry_after.strip().isdigit() and int(retry_after) > 0 else None
    return ErroGestnota(" ".join(p for p in partes if p), status=status, codigo=corpo.get("error") or f"http_{status}", detalhes=detalhes, esperar=esperar)


def _parte(texto: str) -> str:
    return urllib.parse.quote(str(texto), safe="")


class Notas:
    def __init__(self, conexao: _Conexao) -> None:
        self._conexao = conexao

    def emitir(self, pedido: Mapping[str, Any], *, chave: Union[str, int], aguardar: bool = False) -> dict[str, Any]:
        """Emite a nota. Confira sempre ``nota["status"]``: recusa do governo não é exceção.

        ``chave`` identifica o pedido no seu sistema (ex.: "pagamento-8412"): repetir com a mesma chave devolve a mesma nota.
        Use o número do pagamento, não um valor sorteado na hora. Com ``aguardar``, espera até 25 s pela autorização.
        """
        c = str(chave).strip() if isinstance(chave, (str, int)) and not isinstance(chave, bool) else ""
        if not re.fullmatch(r"[\x20-\x7e]{1,100}", c):
            raise ValueError(
                'Informe a chave do pedido (ex.: chave="pagamento-123"), até 100 caracteres, sem acento. É ela que impede a nota em '
                "dobro: use o número do pagamento, não um valor sorteado na hora."
            )
        return self._conexao.pedir(
            "POST", "/notas", pedido, consulta={"aguardar": 1} if aguardar else None, cabecalhos={"Idempotency-Key": c}, repetir=True, tempo_limite=45 if aguardar else None
        )

    def simular(self, pedido: Mapping[str, Any]) -> dict[str, Any]:
        """Confere o pedido e mostra o que sairia, sem emitir. ``pedido["empresa"]`` pode ser o cadastro inteiro, sem certificado."""
        return self._conexao.pedir("POST", "/notas/simular", pedido, repetir=True)

    def consultar(self, id: str) -> dict[str, Any]:
        return self._conexao.pedir("GET", f"/notas/{_parte(id)}", repetir=True)

    def listar(self, *, referencia: Optional[str] = None, status: Optional[str] = None, limite: Optional[int] = None) -> list[dict[str, Any]]:
        """Notas mais recentes primeiro (``limite`` de 1 a 200)."""
        return self._conexao.pedir("GET", "/notas", consulta={"referencia": referencia, "status": status, "limite": limite}, repetir=True)

    def esperar(self, id: str, *, ate: float = 60, intervalo: float = 2) -> dict[str, Any]:
        """Consulta até a nota sair da fila ou o tempo acabar (``ate``, em segundos). Se acabar, devolve a nota como está."""
        fim = time.monotonic() + ate
        while True:
            nota = self.consultar(id)
            if not nota["em_andamento"] or time.monotonic() + intervalo > fim:
                return nota
            time.sleep(intervalo)

    def xml(self, id: str) -> str:
        """XML autorizado. É o documento fiscal: guarde."""
        return self._conexao.pedir("GET", f"/notas/{_parte(id)}/xml", repetir=True, bruto=True).decode("utf-8")

    def pdf(self, id: str) -> bytes:
        """PDF da nota."""
        return self._conexao.pedir("GET", f"/notas/{_parte(id)}/pdf", repetir=True, bruto=True)

    def cancelar(self, id: str, *, codigo: Union[str, int], motivo: str) -> dict[str, Any]:
        """``codigo``: "1" erro na emissão, "2" serviço não prestado, "9" outros. ``motivo``: 15 caracteres ou mais."""
        return self._conexao.pedir("POST", f"/notas/{_parte(id)}/cancelar", {"codigo": str(codigo), "motivo": motivo}, tempo_limite=45)

    def reenviar(self, id: str) -> dict[str, Any]:
        """Manda de novo uma nota rejeitada ou com erro, depois de corrigir o cadastro."""
        return self._conexao.pedir("POST", f"/notas/{_parte(id)}/reenviar")


class Empresas:
    """Cadastro das empresas dos seus clientes. Precisa de um token com a permissão de cadastrar empresas."""

    def __init__(self, conexao: _Conexao) -> None:
        self._conexao = conexao

    @staticmethod
    def _rota(cnpj: str) -> str:
        return "/empresas/" + _parte(re.sub(r"[.\-/\s]", "", str(cnpj)))

    def listar(self) -> list[dict[str, Any]]:
        return self._conexao.pedir("GET", "/empresas", repetir=True)

    def consultar(self, cnpj: str) -> dict[str, Any]:
        return self._conexao.pedir("GET", self._rota(cnpj), repetir=True)

    def cadastrar(self, dados: Mapping[str, Any]) -> dict[str, Any]:
        """Cadastra com certificado e serviços, tudo ou nada. Para o certificado, use ``gestnota.certificado()``."""
        return self._conexao.pedir("POST", "/empresas", dados)

    def alterar(self, cnpj: str, dados: Mapping[str, Any]) -> dict[str, Any]:
        """Muda só os campos enviados. ``{"ambiente": "producao"}`` passa a emitir notas de verdade."""
        return self._conexao.pedir("PATCH", self._rota(cnpj), dados)

    def trocar_certificado(self, cnpj: str, certificado: Mapping[str, str]) -> dict[str, Any]:
        return self._conexao.pedir("PUT", self._rota(cnpj) + "/certificado", certificado)

    def gravar_servico(self, cnpj: str, apelido: str, servico: Mapping[str, Any]) -> dict[str, Any]:
        """Cria o serviço ou troca o cadastro inteiro dele."""
        return self._conexao.pedir("PUT", f"{self._rota(cnpj)}/servicos/{_parte(apelido)}", servico)

    def remover_servico(self, cnpj: str, apelido: str) -> dict[str, Any]:
        return self._conexao.pedir("DELETE", f"{self._rota(cnpj)}/servicos/{_parte(apelido)}")

    def gravar_token_prefeitura(self, cnpj: str, token: Optional[str]) -> dict[str, Any]:
        """Código gerado no portal da prefeitura, nas cidades que exigem. ``None`` apaga."""
        return self._conexao.pedir("PUT", self._rota(cnpj) + "/token-prefeitura", {"token": token})


class Gestnota:
    """Cliente da API de NFS-e da Gestnota.

    ``token`` vem do parâmetro ou da variável GESTNOTA_TOKEN; ``url``, do parâmetro, de GESTNOTA_URL ou do endereço oficial.
    ``tentativas`` vale só para os pedidos que podem ser repetidos sem risco.
    """

    def __init__(self, token: Optional[str] = None, *, url: Optional[str] = None, tempo_limite: float = 30, tentativas: int = 3) -> None:
        token = (token if token is not None else os.environ.get("GESTNOTA_TOKEN", "")).strip()
        if not token:
            raise ValueError("Informe o token da integração (ou a variável GESTNOTA_TOKEN).")
        self._conexao = _Conexao(token, url or os.environ.get("GESTNOTA_URL") or URL_PADRAO, tempo_limite, tentativas)
        self.notas = Notas(self._conexao)
        self.empresas = Empresas(self._conexao)

    def conta(self) -> dict[str, Any]:
        """Plano da conta e quantas notas já foram emitidas no mês."""
        return self._conexao.pedir("GET", "/conta", repetir=True)
