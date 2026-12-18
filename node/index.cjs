'use strict';
// SDK da API de NFS-e da Gestnota para Node.js 18 ou mais novo. Sem dependências.
// Os nomes dos campos são os mesmos da API: o que está na documentação vale aqui.
const crypto = require('node:crypto');
const fs = require('node:fs');

const VERSAO = '0.1.0';
const URL_PADRAO = 'https://api-nfe.gestnota.com.br/v1';
const REPETIR_EM = new Set([429, 500, 502, 503, 504]);
// Quando a API pede uma espera maior que esta, o SDK devolve o erro em vez de segurar o seu sistema.
const ESPERA_MAXIMA_S = 30;

const dormir = (ms) => new Promise((r) => setTimeout(r, ms));

/** Erro respondido pela API: `status` (HTTP), `codigo` (ex.: "pedido_invalido") e `detalhes` ([{ campo, mensagem }]). */
class ErroGestnota extends Error {
  constructor(mensagem, { status = 0, codigo = 'erro', detalhes = [], esperar = null, causa } = {}) {
    super(mensagem, causa ? { cause: causa } : undefined);
    this.name = 'ErroGestnota';
    this.status = status;
    this.codigo = codigo;
    this.detalhes = detalhes;
    /** Segundos que a API pediu para esperar antes de repetir (só no 429). */
    this.esperar = esperar;
  }
}

/** A API não respondeu (rede, tempo esgotado). Na emissão, repita com a mesma chave: a nota nunca sai em dobro. */
class ErroConexao extends ErroGestnota {
  constructor(mensagem, opcoes) {
    super(mensagem, { codigo: 'sem_conexao', ...opcoes });
    this.name = 'ErroConexao';
  }
}

/** O aviso não foi assinado com o seu segredo: não confie no conteúdo. */
class ErroAssinatura extends ErroGestnota {
  constructor(mensagem) {
    super(mensagem, { codigo: 'assinatura_invalida' });
    this.name = 'ErroAssinatura';
  }
}

function conferirUrl(url) {
  const u = new URL(url);
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname);
  if (u.protocol !== 'https:' && !local) throw new TypeError('Use um endereço https: o token vai em todo pedido.');
  return url.replace(/\/+$/, '');
}

const cnpjDaRota = (cnpj) => encodeURIComponent(String(cnpj ?? '').replace(/[.\-/\s]/g, ''));

function conferirChave(chave) {
  const c = typeof chave === 'number' ? String(chave) : chave;
  if (typeof c !== 'string' || !/^[\x20-\x7e]{1,100}$/.test(c.trim())) {
    throw new TypeError('Informe a chave do pedido ({ chave: "pagamento-123" }), até 100 caracteres, sem acento. É ela que impede a nota em dobro: use o número do pagamento, não um valor sorteado na hora.');
  }
  return c.trim();
}

class Gestnota {
  #token;
  #url;
  #tempoLimite;
  #tentativas;
  #fetch;

  constructor({ token = process.env.GESTNOTA_TOKEN, url = process.env.GESTNOTA_URL || URL_PADRAO, tempoLimite = 30000, tentativas = 3, fetch: buscar } = {}) {
    if (typeof token !== 'string' || !token.trim()) throw new TypeError('Informe o token da integração (ou a variável GESTNOTA_TOKEN).');
    this.#token = token.trim();
    this.#url = conferirUrl(url);
    this.#tempoLimite = tempoLimite;
    this.#tentativas = Math.max(1, Number(tentativas) || 1);
    this.#fetch = buscar || globalThis.fetch;
    const pedir = this.#pedir.bind(this);
    this.notas = new Notas(pedir);
    this.empresas = new Empresas(pedir);
  }

  /** Plano da conta e quantas notas já foram emitidas no mês. */
  conta() {
    return this.#pedir('GET', '/conta');
  }

  /**
   * `repetir`: só nos pedidos em que repetir não muda nada (consulta, simulação e emissão, que leva a chave).
   * Cancelar e cadastrar não repetem sozinhos: quem chamou decide depois de consultar.
   */
  async #pedir(metodo, rota, { corpo, consulta, cabecalhos, repetir = metodo === 'GET', tempoLimite = this.#tempoLimite, formato = 'json' } = {}) {
    const filtros = Object.entries(consulta || {}).filter(([, v]) => v !== undefined && v !== null && v !== '');
    const endereco = `${this.#url}${rota}${filtros.length ? `?${new URLSearchParams(filtros.map(([c, v]) => [c, String(v)]))}` : ''}`;
    const opcoes = {
      method: metodo,
      redirect: 'error', // redirecionar levaria o token e trocaria POST por GET
      headers: {
        Authorization: `Bearer ${this.#token}`,
        Accept: formato === 'json' ? 'application/json' : '*/*',
        'User-Agent': `gestnota-node/${VERSAO} node/${process.versions.node}`,
        ...(corpo === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...cabecalhos,
      },
      body: corpo === undefined ? undefined : JSON.stringify(corpo),
    };
    for (let tentativa = 1; ; tentativa++) {
      const ultima = !repetir || tentativa >= this.#tentativas;
      let erro;
      try {
        const r = await this.#fetch(endereco, { ...opcoes, signal: AbortSignal.timeout(tempoLimite) });
        if (r.ok) {
          if (formato === 'arquivo') return Buffer.from(await r.arrayBuffer());
          if (formato === 'texto') return await r.text();
          return (await r.json()).data;
        }
        erro = await erroDaResposta(r);
      } catch (e) {
        const demorou = e?.name === 'TimeoutError';
        erro = new ErroConexao(demorou ? `A API não respondeu em ${tempoLimite / 1000} s.` : 'Não foi possível falar com a API da Gestnota.', { causa: e });
      }
      if (ultima || (erro.status && !REPETIR_EM.has(erro.status)) || (erro.esperar ?? 0) > ESPERA_MAXIMA_S) throw erro;
      await dormir(erro.esperar !== null ? erro.esperar * 1000 : 400 * 2 ** (tentativa - 1) + Math.random() * 200);
    }
  }
}

async function erroDaResposta(r) {
  const corpo = await r.json().catch(() => null);
  const detalhes = Array.isArray(corpo?.detalhes) ? corpo.detalhes : [];
  const campos = detalhes.map((d) => (d.campo ? `${d.campo}: ${d.mensagem}` : d.mensagem || d.descricao)).filter(Boolean);
  const esperar = Number(r.headers.get('retry-after'));
  return new ErroGestnota([corpo?.message || `A API respondeu HTTP ${r.status}.`, ...campos].join(' '), {
    status: r.status,
    codigo: corpo?.error || `http_${r.status}`,
    detalhes,
    esperar: Number.isFinite(esperar) && esperar > 0 ? esperar : null,
  });
}

class Notas {
  #pedir;
  constructor(pedir) {
    this.#pedir = pedir;
  }

  /**
   * Emite a nota. `chave` identifica o pedido no seu sistema (ex.: "pagamento-8412"): repetir com a mesma chave devolve a
   * mesma nota. Com `aguardar`, espera até 25 s pela autorização. Confira sempre `nota.status`: recusa do governo não é exceção.
   */
  async emitir(pedido, { chave, aguardar = false } = {}) {
    return this.#pedir('POST', '/notas', {
      corpo: pedido,
      consulta: aguardar ? { aguardar: 1 } : undefined,
      cabecalhos: { 'Idempotency-Key': conferirChave(chave) },
      repetir: true,
      ...(aguardar ? { tempoLimite: 45000 } : {}),
    });
  }

  /** Confere o pedido e mostra o que sairia, sem emitir nada. `pedido.empresa` pode ser o cadastro inteiro, sem certificado. */
  async simular(pedido) {
    return this.#pedir('POST', '/notas/simular', { corpo: pedido, repetir: true });
  }

  async consultar(id) {
    return this.#pedir('GET', `/notas/${encodeURIComponent(id)}`);
  }

  /** Notas mais recentes primeiro. Filtros: referencia, status, limite (1 a 200). */
  async listar(filtros = {}) {
    return this.#pedir('GET', '/notas', { consulta: filtros });
  }

  /** Consulta até a nota sair da fila ou o tempo acabar (`ate`, em ms). Se acabar, devolve a nota como está. */
  async esperar(id, { ate = 60000, intervalo = 2000 } = {}) {
    const fim = Date.now() + ate;
    for (;;) {
      const nota = await this.consultar(id);
      if (!nota.em_andamento || Date.now() + intervalo > fim) return nota;
      await dormir(intervalo);
    }
  }

  /** XML autorizado, em texto. É o documento fiscal: guarde. */
  async xml(id) {
    return this.#pedir('GET', `/notas/${encodeURIComponent(id)}/xml`, { formato: 'texto' });
  }

  /** PDF da nota, em Buffer. */
  async pdf(id) {
    return this.#pedir('GET', `/notas/${encodeURIComponent(id)}/pdf`, { formato: 'arquivo' });
  }

  /** `codigo`: "1" erro na emissão, "2" serviço não prestado, "9" outros. `motivo`: 15 caracteres ou mais. */
  async cancelar(id, { codigo, motivo } = {}) {
    return this.#pedir('POST', `/notas/${encodeURIComponent(id)}/cancelar`, { corpo: { codigo: codigo === undefined ? undefined : String(codigo), motivo }, tempoLimite: 45000 });
  }

  /** Manda de novo uma nota rejeitada ou com erro, depois de corrigir o cadastro. */
  async reenviar(id) {
    return this.#pedir('POST', `/notas/${encodeURIComponent(id)}/reenviar`);
  }
}

class Empresas {
  #pedir;
  constructor(pedir) {
    this.#pedir = pedir;
  }

  async listar() {
    return this.#pedir('GET', '/empresas');
  }

  async consultar(cnpj) {
    return this.#pedir('GET', `/empresas/${cnpjDaRota(cnpj)}`);
  }

  /** Cadastra com certificado e serviços, tudo ou nada. Para o certificado, use Gestnota.certificado(). */
  async cadastrar(dados) {
    return this.#pedir('POST', '/empresas', { corpo: dados });
  }

  /** Muda só os campos enviados. `{ ambiente: "producao" }` passa a emitir notas de verdade. */
  async alterar(cnpj, dados) {
    return this.#pedir('PATCH', `/empresas/${cnpjDaRota(cnpj)}`, { corpo: dados });
  }

  async trocarCertificado(cnpj, certificado) {
    return this.#pedir('PUT', `/empresas/${cnpjDaRota(cnpj)}/certificado`, { corpo: certificado });
  }

  /** Cria o serviço ou troca o cadastro inteiro dele. */
  async gravarServico(cnpj, apelido, servico) {
    return this.#pedir('PUT', `/empresas/${cnpjDaRota(cnpj)}/servicos/${encodeURIComponent(apelido)}`, { corpo: servico });
  }

  async removerServico(cnpj, apelido) {
    return this.#pedir('DELETE', `/empresas/${cnpjDaRota(cnpj)}/servicos/${encodeURIComponent(apelido)}`);
  }

  /** Código gerado no portal da prefeitura, nas cidades que exigem. `null` apaga. */
  async gravarTokenPrefeitura(cnpj, token) {
    return this.#pedir('PUT', `/empresas/${cnpjDaRota(cnpj)}/token-prefeitura`, { corpo: { token } });
  }
}

/** Lê o .pfx (caminho ou Buffer) no formato que a API recebe. */
Gestnota.certificado = function certificado(arquivo, senha) {
  const conteudo = Buffer.isBuffer(arquivo) ? arquivo : fs.readFileSync(arquivo);
  return { arquivo: conteudo.toString('base64'), senha: String(senha ?? '') };
};

/**
 * Confere a assinatura de um aviso (webhook) e devolve { evento, nota }. `corpo` é o que chegou, sem passar por JSON.parse;
 * `assinatura` é o cabeçalho X-Notas-Assinatura; `segredo` é o da sua integração.
 */
Gestnota.lerAviso = function lerAviso(corpo, assinatura, segredo) {
  if (typeof corpo !== 'string' && !(corpo instanceof Uint8Array)) throw new TypeError('Passe o corpo do aviso como chegou (texto ou Buffer), antes do JSON.parse.');
  if (!segredo) throw new TypeError('Informe o segredo dos avisos da sua integração.');
  const esperada = Buffer.from(`sha256=${crypto.createHmac('sha256', segredo).update(corpo).digest('hex')}`);
  const recebida = Buffer.from(String(assinatura ?? ''));
  if (recebida.length !== esperada.length || !crypto.timingSafeEqual(recebida, esperada)) throw new ErroAssinatura('A assinatura do aviso não confere.');
  return JSON.parse(typeof corpo === 'string' ? corpo : Buffer.from(corpo).toString('utf8'));
};

Gestnota.versao = VERSAO;

module.exports = { Gestnota, ErroGestnota, ErroConexao, ErroAssinatura };
