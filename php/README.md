# Gestnota para PHP

Emita NFS-e de dentro do seu sistema pela API da Gestnota. PHP 8.1 ou mais novo, só com a extensão cURL.

```bash
composer require gestnota/gestnota
```

## Comece pela simulação

Não precisa de certificado nem de empresa cadastrada. Nada é emitido: a API confere o pedido e mostra o que sairia.

```php
use Gestnota\Gestnota;

$gestnota = new Gestnota(getenv('GESTNOTA_TOKEN'));

$simulacao = $gestnota->notas->simular([
    'empresa' => [
        'cnpj' => '11444777000161',
        'razao_social' => 'Serra Azul Tecnologia Ltda',
        'cod_municipio' => '4314902',
        'op_simples' => 3,
        'reg_ap_trib_sn' => 1,
        'servicos' => [[
            'apelido' => 'suporte',
            'c_trib_nac' => '010701',
            'descricao_padrao' => 'Suporte técnico mensal do sistema',
            'tot_trib' => ['modo' => 'simples', 'sn' => '6.00'],
        ]],
    ],
    'servico' => 'suporte',
    'valor' => '349.00',
    'tomador' => ['documento' => '111.444.777-35', 'nome' => 'Mariana Costa'],
]);

var_dump($simulacao['pode_emitir']); // false
print_r($simulacao['pendencias']);   // certificado_ausente
```

A simulação não garante a autorização: quem autoriza é o governo ou a prefeitura.

## Cadastre a empresa

Ela entra em ambiente de testes, sem valor fiscal. Os dados são os da simulação, mais o certificado.

```php
$gestnota->empresas->cadastrar($dadosDaEmpresa + [
    'certificado' => Gestnota::certificado('/caminho/serra-azul.pfx', getenv('SENHA_DO_CERTIFICADO')),
]);

// Quando as notas de teste estiverem certas:
$gestnota->empresas->alterar('11444777000161', ['ambiente' => 'producao']);
```

## Emita

```php
$nota = $gestnota->notas->emitir([
    'empresa' => '11444777000161',
    'servico' => 'suporte',
    'valor' => '349.00',
    'referencia' => 'assinatura-1042',
    'tomador' => ['documento' => '111.444.777-35', 'nome' => 'Mariana Costa'],
], chave: 'pagamento-8412', aguardar: true);

if ($nota['status'] === 'autorizada') {
    file_put_contents('nota.pdf', $gestnota->notas->pdf($nota['id']));
    file_put_contents('nota.xml', $gestnota->notas->xml($nota['id']));
} elseif ($nota['status'] === 'rejeitada') {
    print_r($nota['erros']); // o motivo do governo
}
```

**A chave é obrigatória e impede a nota em dobro.** Use algo que já existe no seu sistema, como o número do pagamento. Se a conexão cair, repita com a mesma chave: a API devolve a nota que já existe. Não use um valor sorteado na hora.

Sem `aguardar`, a nota volta `pendente` e o resultado chega pelo aviso. Também dá para consultar: `$gestnota->notas->esperar($nota['id'])`.

## Receba os avisos

Confira a assinatura com o corpo como chegou, antes do `json_decode`.

```php
$aviso = Gestnota::lerAviso(
    file_get_contents('php://input'),
    $_SERVER['HTTP_X_NOTAS_ASSINATURA'] ?? null,
    getenv('GESTNOTA_SEGREDO'),
);
// $aviso['evento']: nota.autorizada, nota.rejeitada, nota.erro ou nota.cancelada
http_response_code(200);
```

No Laravel, use `$request->getContent()` e `$request->header('X-Notas-Assinatura')`. Assinatura errada lança `ErroAssinatura`.

## Erros

```php
use Gestnota\ErroConexao;
use Gestnota\ErroGestnota;

try {
    $gestnota->notas->emitir($pedido, $chave);
} catch (ErroConexao $erro) {
    // A API não respondeu. Tente de novo mais tarde, com a mesma chave.
} catch (ErroGestnota $erro) {
    print_r([$erro->status, $erro->codigo, $erro->detalhes]); // 422 pedido_invalido [campo, mensagem]
}
```

Recusa do governo não é exceção: vem em `$nota['status']` e `$nota['erros']`.

O SDK repete sozinho, até 3 vezes, só o que pode ser repetido sem risco: consultas, simulação e emissão. Cancelamento e cadastro não são repetidos; consulte antes de tentar de novo.

## Tudo o que dá para fazer

| | |
|---|---|
| `notas` | `simular`, `emitir`, `consultar`, `listar`, `esperar`, `xml`, `pdf`, `cancelar`, `reenviar` |
| `empresas` | `cadastrar`, `consultar`, `listar`, `alterar`, `trocarCertificado`, `gravarServico`, `removerServico`, `gravarTokenPrefeitura` |
| `conta()` | plano e notas do mês |

Opções: `new Gestnota($token, $url, tempoLimite: 30, tentativas: 3)`. Sem `$token`, vale a variável `GESTNOTA_TOKEN`.

O token fica no seu servidor, nunca no navegador nem no aplicativo.

Para pedir o token, fale com a Gestnota em [gestnota.com.br](https://gestnota.com.br/). Licença MIT.
