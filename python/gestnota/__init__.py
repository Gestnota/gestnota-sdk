"""SDK da API de NFS-e da Gestnota. Python 3.9 ou mais novo, sem dependências.

Os nomes dos campos são os mesmos da API: o que está na documentação vale aqui.
"""

from ._versao import VERSAO as __version__
from .avisos import ler_aviso
from .cliente import Gestnota, certificado
from .erros import ErroAssinatura, ErroConexao, ErroGestnota

__all__ = ["Gestnota", "ErroGestnota", "ErroConexao", "ErroAssinatura", "certificado", "ler_aviso", "__version__"]
