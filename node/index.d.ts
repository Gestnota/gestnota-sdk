/** Reais com até 2 casas, como texto ("349.00") ou número. */
export type Valor = string | number;

export type Situacao = 'pendente' | 'enviando' | 'incerta' | 'autorizada' | 'rejeitada' | 'erro' | 'cancelada';

export interface Endereco {
  cod_municipio: string;
  cep: string;
  logradouro: string;
  numero?: string;
  complemento?: string | null;
  bairro: string;
}

export interface Tomador {
  /** CPF ou CNPJ, com ou sem pontuação. */
  documento: string;
  nome: string;
  email?: string | null;
  telefone?: string | null;
  im?: string | null;
  endereco?: Endereco | null;
}

/** Dados do imóvel, só na nota de aluguel (99.03). Campos completos na documentação. */
export interface Locacao {
  imovel: Record<string, unknown>;
  vencimento_original?: string;
  ajustes?: Array<{ tipo: string; valor: Valor; [campo: string]: unknown }>;
  [campo: string]: unknown;
}

export interface PedidoNota {
  /** CNPJ da empresa que emite. Pode faltar quando o token é de uma empresa só. */
  empresa?: string;
  /** Apelido do serviço no cadastro da empresa. */
  servico: string;
  valor: Valor;
  /** O seu identificador, para achar a nota depois. */
  referencia?: string;
  /** AAAA-MM-DD. Padrão: hoje. */
  competencia?: string;
  descricao?: string;
  tomador?: Tomador | null;
  retencoes?: { irrf?: Valor; csll?: Valor; cp?: Valor };
  locacao?: Locacao;
  imovel?: Record<string, unknown>;
  tipo_operacao?: '1' | '2' | '3' | '4' | '5';
}

export interface MensagemGoverno {
  codigo: string;
  descricao: string;
  complemento?: string;
}

export interface Nota {
  id: string;
  status: Situacao;
  /** `true` enquanto a nota está na fila ou esperando o governo. */
  em_andamento: boolean;
  empresa: string;
  servico: string;
  referencia: string | null;
  valor: string;
  competencia: string;
  dps: { id: string; serie: string; numero: number };
  chave_acesso: string | null;
  numero_nfse: string | null;
  codigo_verificacao?: string | null;
  link_prefeitura?: string | null;
  erros: MensagemGoverno[] | null;
  alertas: MensagemGoverno[] | null;
  cancelamento: Record<string, unknown> | null;
  criada_em: string;
  atualizada_em: string;
}

export interface TotalTributos {
  modo: 'nao_informar' | 'percentual' | 'simples';
  fed?: Valor;
  est?: Valor;
  mun?: Valor;
  sn?: Valor;
}

export interface Servico {
  /** Código de tributação nacional, 6 dígitos (ex.: "010701"). */
  c_trib_nac: string;
  descricao_padrao: string;
  c_trib_mun?: string | null;
  c_nbs?: string | null;
  trib_issqn?: 1 | 2 | 3 | 4;
  ret_issqn?: 1 | 2 | 3;
  aliquota?: Valor | null;
  tot_trib?: TotalTributos;
  local_prestacao?: string | null;
  ibs_ind_op?: string | null;
  ibs_class_trib?: string | null;
  ibs_tp_oper?: '1' | '2' | '3' | '4' | '5' | null;
  cod_servico_sp?: string | null;
  cod_prefeitura?: string | null;
}

export interface DadosEmpresa {
  razao_social?: string;
  /** Código IBGE, 7 dígitos. */
  cod_municipio?: string;
  municipio?: string | null;
  /** 1 fora do Simples, 2 MEI, 3 ME/EPP do Simples. */
  op_simples?: 1 | 2 | 3;
  reg_ap_trib_sn?: 1 | 2 | 3 | null;
  reg_esp_trib?: number;
  /** "producao_restrita" = testes, sem valor fiscal (padrão). */
  ambiente?: 'producao' | 'producao_restrita';
  serie?: string;
  proximo_numero?: number;
  email?: string | null;
  fone?: string | null;
  im?: string | null;
  ibscbs?: 'auto' | 'sempre' | 'nao';
  sistema?: string | null;
  endereco?: Omit<Endereco, 'cod_municipio'> | null;
}

/** O que Gestnota.certificado() devolve. */
export interface Certificado {
  arquivo: string;
  senha: string;
}

export interface CadastroSimulado extends DadosEmpresa {
  cnpj: string;
  cod_municipio: string;
  op_simples: 1 | 2 | 3;
  servicos: Array<Servico & { apelido: string }>;
}

export interface NovaEmpresa extends CadastroSimulado {
  certificado: Certificado;
  token_prefeitura?: string;
}

export interface Empresa extends DadosEmpresa {
  cnpj: string;
  ativa: boolean;
  certificado: { titular: string; valido_ate: string; dias_restantes: number; situacao: 'valido' | 'vence_em_breve' | 'vencido' };
  servicos: Array<Servico & { apelido: string }>;
  emite_por: string;
  tem_token_prefeitura: boolean;
}

/** A lista traz um resumo: os serviços vêm só com o apelido. */
export interface ResumoEmpresa {
  cnpj: string;
  razao_social: string;
  cod_municipio: string;
  ambiente: 'producao' | 'producao_restrita';
  ativa: boolean;
  certificado: Empresa['certificado'];
  servicos: unknown[];
}

export interface Simulacao {
  simulacao: true;
  /** `true` quando o mesmo pedido, em `emitir`, entraria na fila. */
  pode_emitir: boolean;
  /** O que falta no cadastro (ex.: certificado_ausente). */
  pendencias: Array<{ codigo: string; mensagem: string }>;
  empresa: string;
  ambiente: 'producao' | 'producao_restrita';
  emite_por: string;
  servico: string;
  codigo_servico: string;
  descricao: string;
  valor: string;
  competencia: string;
  referencia: string | null;
  tomador: { documento: string; nome: string } | null;
  retencoes: Record<string, string>;
  /** O documento sem assinatura. `null` nas prefeituras de leiaute próprio. */
  xml: string | null;
}

export interface Conta {
  plano: string | null;
  nome?: string;
  mes: string;
  excedente?: 'cobrar' | 'bloquear';
  notas: { emitidas: number; limite: number | null; restantes: number | null; excedentes: number };
  empresas: { ativas: number; limite: number | null };
  [campo: string]: unknown;
}

export interface Aviso {
  evento: 'nota.autorizada' | 'nota.rejeitada' | 'nota.erro' | 'nota.cancelada';
  nota: Nota;
}

export interface Opcoes {
  /** Token da integração. Padrão: variável GESTNOTA_TOKEN. */
  token?: string;
  /** Endereço da API. Padrão: variável GESTNOTA_URL ou o endereço oficial. */
  url?: string;
  /** Em ms. Padrão: 30000. */
  tempoLimite?: number;
  /** Quantas vezes tentar os pedidos que podem ser repetidos sem risco. Padrão: 3. */
  tentativas?: number;
  fetch?: typeof globalThis.fetch;
}

export class Gestnota {
  constructor(opcoes?: Opcoes);
  readonly notas: {
    emitir(pedido: PedidoNota, opcoes: { chave: string | number; aguardar?: boolean }): Promise<Nota>;
    simular(pedido: Omit<PedidoNota, 'empresa'> & { empresa?: string | CadastroSimulado }): Promise<Simulacao>;
    consultar(id: string): Promise<Nota>;
    listar(filtros?: { referencia?: string; status?: Situacao; limite?: number }): Promise<Nota[]>;
    esperar(id: string, opcoes?: { ate?: number; intervalo?: number }): Promise<Nota>;
    xml(id: string): Promise<string>;
    pdf(id: string): Promise<Buffer>;
    cancelar(id: string, dados: { codigo: '1' | '2' | '9' | 1 | 2 | 9; motivo: string }): Promise<Nota>;
    reenviar(id: string): Promise<Nota>;
  };
  readonly empresas: {
    listar(): Promise<ResumoEmpresa[]>;
    consultar(cnpj: string): Promise<Empresa>;
    cadastrar(dados: NovaEmpresa): Promise<Empresa>;
    alterar(cnpj: string, dados: DadosEmpresa & { ativa?: boolean }): Promise<Empresa>;
    trocarCertificado(cnpj: string, certificado: Certificado): Promise<Empresa>;
    gravarServico(cnpj: string, apelido: string, servico: Servico): Promise<Empresa>;
    removerServico(cnpj: string, apelido: string): Promise<Empresa>;
    gravarTokenPrefeitura(cnpj: string, token: string | null): Promise<Empresa>;
  };
  conta(): Promise<Conta>;
  /** Lê o .pfx (caminho ou Buffer) no formato que a API recebe. */
  static certificado(arquivo: string | Buffer, senha: string): Certificado;
  /** Confere a assinatura do aviso e devolve o conteúdo. `corpo` é o que chegou, antes do JSON.parse. */
  static lerAviso(corpo: string | Uint8Array, assinatura: string | null | undefined, segredo: string): Aviso;
  static readonly versao: string;
}

export class ErroGestnota extends Error {
  /** HTTP da resposta; 0 quando a API não respondeu. */
  status: number;
  codigo: string;
  detalhes: Array<{ campo?: string; mensagem?: string; codigo?: string; descricao?: string }>;
  /** Segundos que a API pediu para esperar (429). */
  esperar: number | null;
}
export class ErroConexao extends ErroGestnota {}
export class ErroAssinatura extends ErroGestnota {}

export default Gestnota;
