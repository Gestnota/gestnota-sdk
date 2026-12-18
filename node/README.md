# Gestnota para Node.js

Emita NFS-e de dentro do seu sistema pela API da Gestnota. Node 18 ou mais novo, sem dependências, com tipos para TypeScript.

```bash
npm install gestnota
```

## Comece pela simulação

Não precisa de certificado nem de empresa cadastrada. Nada é emitido: a API confere o pedido e mostra o que sairia.

```js
import { Gestnota } from 'gestnota';

const gestnota = new Gestnota({ token: process.env.GESTNOTA_TOKEN });

const simulacao = await gestnota.notas.simular({
  empresa: {
    cnpj: '11444777000161',
    razao_social: 'Serra Azul Tecnologia Ltda',
    cod_municipio: '4314902',
    op_simples: 3,
    reg_ap_trib_sn: 1,
    servicos: [
      {
        apelido: 'suporte',
        c_trib_nac: '010701',
        descricao_padrao: 'Suporte técnico mensal do sistema',
        tot_trib: { modo: 'simples', sn: '6.00' },
      },
    ],
  },
  servico: 'suporte',
  valor: '349.00',
  tomador: { documento: '111.444.777-35', nome: 'Mariana Costa' },
});

console.log(simulacao.pode_emitir); // false
console.log(simulacao.pendencias); // [{ codigo: 'certificado_ausente', mensagem: '…' }]
```

A simulação não garante a autorização: quem autoriza é o governo ou a prefeitura.

## Cadastre a empresa

Ela entra em ambiente de testes, sem valor fiscal. Os dados são os da simulação, mais o certificado.

```js
await gestnota.empresas.cadastrar({
  ...dadosDaEmpresa,
  certificado: Gestnota.certificado('./serra-azul.pfx', process.env.SENHA_DO_CERTIFICADO),
});

// Quando as notas de teste estiverem certas:
await gestnota.empresas.alterar('11444777000161', { ambiente: 'producao' });
```

## Emita

```js
const nota = await gestnota.notas.emitir(
  {
    empresa: '11444777000161',
    servico: 'suporte',
    valor: '349.00',
    referencia: 'assinatura-1042',
    tomador: { documento: '111.444.777-35', nome: 'Mariana Costa' },
  },
  { chave: 'pagamento-8412', aguardar: true },
);

if (nota.status === 'autorizada') {
  const pdf = await gestnota.notas.pdf(nota.id); // Buffer
  const xml = await gestnota.notas.xml(nota.id); // texto
} else if (nota.status === 'rejeitada') {
  console.log(nota.erros); // o motivo do governo
}
```

**A chave é obrigatória e impede a nota em dobro.** Use algo que já existe no seu sistema, como o número do pagamento. Se a conexão cair, repita com a mesma chave: a API devolve a nota que já existe. Não use um valor sorteado na hora.

Sem `aguardar`, a nota volta `pendente` e o resultado chega pelo aviso. Também dá para consultar: `gestnota.notas.esperar(nota.id)`.

## Receba os avisos

Confira a assinatura com o corpo como chegou, antes do `JSON.parse`.

```js
app.post('/avisos', express.raw({ type: 'application/json' }), (req, res) => {
  const { evento, nota } = Gestnota.lerAviso(req.body, req.get('X-Notas-Assinatura'), process.env.GESTNOTA_SEGREDO);
  // evento: nota.autorizada, nota.rejeitada, nota.erro ou nota.cancelada
  res.sendStatus(200);
});
```

Assinatura errada lança `ErroAssinatura`.

## Erros

```js
import { ErroConexao, ErroGestnota } from 'gestnota';

try {
  await gestnota.notas.emitir(pedido, { chave });
} catch (erro) {
  if (erro instanceof ErroConexao) {
    // A API não respondeu. Tente de novo mais tarde, com a mesma chave.
  } else if (erro instanceof ErroGestnota) {
    console.log(erro.status, erro.codigo, erro.detalhes); // 422 pedido_invalido [{ campo, mensagem }]
  } else throw erro;
}
```

Recusa do governo não é exceção: vem em `nota.status` e `nota.erros`.

O SDK repete sozinho, até 3 vezes, só o que pode ser repetido sem risco: consultas, simulação e emissão. Cancelamento e cadastro não são repetidos; consulte antes de tentar de novo.

## Tudo o que dá para fazer

| | |
|---|---|
| `notas` | `simular`, `emitir`, `consultar`, `listar`, `esperar`, `xml`, `pdf`, `cancelar`, `reenviar` |
| `empresas` | `cadastrar`, `consultar`, `listar`, `alterar`, `trocarCertificado`, `gravarServico`, `removerServico`, `gravarTokenPrefeitura` |
| `conta()` | plano e notas do mês |

Opções: `new Gestnota({ token, url, tempoLimite: 30000, tentativas: 3 })`. Sem `token`, vale a variável `GESTNOTA_TOKEN`.

O token fica no seu servidor, nunca no navegador nem no aplicativo.

Para pedir o token, fale com a Gestnota em [gestnota.com.br](https://gestnota.com.br/). Licença MIT.
