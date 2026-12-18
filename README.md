# SDKs da Gestnota

Emita NFS-e de dentro do seu sistema pela API da Gestnota. Três linguagens, as mesmas funções.

| Linguagem | Instalar | Guia |
|---|---|---|
| Node.js 18+ | `npm install gestnota` | [node/](node/README.md) |
| PHP 8.1+ | `composer require gestnota/gestnota` | [php/](php/README.md) |
| Python 3.9+ | `pip install gestnota` | [python/](python/README.md) |

Nenhuma tem dependência.

- **Comece sem certificado.** A simulação confere o pedido e mostra o que sairia, sem emitir nada.
- **Sem nota em dobro.** Cada emissão leva uma chave sua, como o número do pagamento. Se a conexão cair, repetir devolve a mesma nota.
- **Avisos assinados.** Cada SDK confere se o aviso veio mesmo da Gestnota.

Para usar, você precisa do token da integração. Peça em [gestnota.com.br](https://gestnota.com.br/).

Licença MIT.
