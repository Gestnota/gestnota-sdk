# Gestnota para Python

Emita NFS-e de dentro do seu sistema pela API da Gestnota. Python 3.9 ou mais novo, sem dependências.

```bash
pip install gestnota
```

## Comece pela simulação

Não precisa de certificado nem de empresa cadastrada. Nada é emitido: a API confere o pedido e mostra o que sairia.

```python
import os
from gestnota import Gestnota

gestnota = Gestnota(os.environ["GESTNOTA_TOKEN"])

simulacao = gestnota.notas.simular({
    "empresa": {
        "cnpj": "11444777000161",
        "razao_social": "Serra Azul Tecnologia Ltda",
        "cod_municipio": "4314902",
        "op_simples": 3,
        "reg_ap_trib_sn": 1,
        "servicos": [{
            "apelido": "suporte",
            "c_trib_nac": "010701",
            "descricao_padrao": "Suporte técnico mensal do sistema",
            "tot_trib": {"modo": "simples", "sn": "6.00"},
        }],
    },
    "servico": "suporte",
    "valor": "349.00",
    "tomador": {"documento": "111.444.777-35", "nome": "Mariana Costa"},
})

print(simulacao["pode_emitir"])  # False
print(simulacao["pendencias"])   # [{'codigo': 'certificado_ausente', 'mensagem': '…'}]
```

A simulação não garante a autorização: quem autoriza é o governo ou a prefeitura.

## Cadastre a empresa

Ela entra em ambiente de testes, sem valor fiscal. Os dados são os da simulação, mais o certificado.

```python
from gestnota import certificado

gestnota.empresas.cadastrar({
    **dados_da_empresa,
    "certificado": certificado("serra-azul.pfx", os.environ["SENHA_DO_CERTIFICADO"]),
})

# Quando as notas de teste estiverem certas:
gestnota.empresas.alterar("11444777000161", {"ambiente": "producao"})
```

## Emita

```python
nota = gestnota.notas.emitir({
    "empresa": "11444777000161",
    "servico": "suporte",
    "valor": "349.00",
    "referencia": "assinatura-1042",
    "tomador": {"documento": "111.444.777-35", "nome": "Mariana Costa"},
}, chave="pagamento-8412", aguardar=True)

if nota["status"] == "autorizada":
    pdf = gestnota.notas.pdf(nota["id"])  # bytes
    xml = gestnota.notas.xml(nota["id"])  # texto
elif nota["status"] == "rejeitada":
    print(nota["erros"])  # o motivo do governo
```

`valor` aceita texto ou `Decimal`.

**A chave é obrigatória e impede a nota em dobro.** Use algo que já existe no seu sistema, como o número do pagamento. Se a conexão cair, repita com a mesma chave: a API devolve a nota que já existe. Não use um valor sorteado na hora.

Sem `aguardar`, a nota volta `pendente` e o resultado chega pelo aviso. Também dá para consultar: `gestnota.notas.esperar(nota["id"])`.

## Receba os avisos

Confira a assinatura com o corpo como chegou, antes do `json.loads`.

```python
from gestnota import ler_aviso

@app.post("/avisos")
def avisos():
    aviso = ler_aviso(request.get_data(), request.headers.get("X-Notas-Assinatura"), os.environ["GESTNOTA_SEGREDO"])
    # aviso["evento"]: nota.autorizada, nota.rejeitada, nota.erro ou nota.cancelada
    return "", 200
```

No Django, use `request.body`. Assinatura errada lança `ErroAssinatura`.

## Erros

```python
from gestnota import ErroConexao, ErroGestnota

try:
    gestnota.notas.emitir(pedido, chave=chave)
except ErroConexao:
    ...  # A API não respondeu. Tente de novo mais tarde, com a mesma chave.
except ErroGestnota as erro:
    print(erro.status, erro.codigo, erro.detalhes)  # 422 pedido_invalido [{'campo': …, 'mensagem': …}]
```

Recusa do governo não é exceção: vem em `nota["status"]` e `nota["erros"]`.

O SDK repete sozinho, até 3 vezes, só o que pode ser repetido sem risco: consultas, simulação e emissão. Cancelamento e cadastro não são repetidos; consulte antes de tentar de novo.

## Tudo o que dá para fazer

| | |
|---|---|
| `notas` | `simular`, `emitir`, `consultar`, `listar`, `esperar`, `xml`, `pdf`, `cancelar`, `reenviar` |
| `empresas` | `cadastrar`, `consultar`, `listar`, `alterar`, `trocar_certificado`, `gravar_servico`, `remover_servico`, `gravar_token_prefeitura` |
| `conta()` | plano e notas do mês |

Opções: `Gestnota(token, url=..., tempo_limite=30, tentativas=3)`. Sem `token`, vale a variável `GESTNOTA_TOKEN`.

O token fica no seu servidor, nunca no navegador nem no aplicativo.

Para pedir o token, fale com a Gestnota em [gestnota.com.br](https://gestnota.com.br/). Licença MIT.
