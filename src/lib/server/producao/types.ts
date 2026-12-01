/**
 * Tipos da "API de Diagramação – Zangraf" (sistema da produção / SAX).
 * Baseados na documentação da API (versão 1.2.0.03). Campos marcados como
 * "a validar" não estão totalmente descritos na documentação.
 */

/** Erro devolvido pela API: {"erro": "mensagem", "campo"?: "..."} */
export type ApiErro = {erro?: string; campo?: string; message?: string};

// ---------- Autenticação ----------
export type TokenResposta = {token: string};

// ---------- Clientes ----------
/** POST /cliente — Pessoa Jurídica: só o CNPJ (dados vêm da ReceitaWS). */
export type ClienteJuridicaBody = {cnpj: string; tipo?: 'J'};
/** POST /cliente — Pessoa Física: todos os dados manualmente (o CPF vai no campo cnpj). */
export type ClienteFisicaBody = {
  cnpj: string; tipo: 'F'; nome: string; email: string; telefone: string;
  endereco: string; numero: string; complemento?: string; bairro: string; cidade: string; estado: string; cep: string;
};
export type ClienteBody = ClienteJuridicaBody | ClienteFisicaBody;
export type ClienteResposta = {id: number; cnpj: string; nome: string};
/** GET /clientes?busca= (até 50) */
export type ClienteSax = {codigo: number; nome: string; razao_social?: string | null; cpf_cnpj?: string | null; cidade?: string | null; estado?: string | null; ativo?: boolean; bloqueado?: boolean};

// ---------- Produtos ----------
export type TipoProduto = 'foto' | 'encadernacao' | 'estojo' | 'outros';
export type Sangria = {superior: number; inferior: number; esquerda: number; direita: number};
export type Dimensoes = {
  unidade: 'mm'; largura: number; altura: number; sangria: Sangria; largura_total: number; altura_total: number;
  px_300dpi: {largura: number; altura: number; largura_total: number; altura_total: number};
};
export type ProdutoSax = {
  codigo: number; descricao: string; sigla: string | null; tipo: string; tipo_codigo: number; ativo: boolean;
  sem_dimensao: boolean; dimensoes: Dimensoes | null; disposicao?: string | null; arquivos_minimo?: number | null; personalizado?: boolean;
};
/** GET /produtos/<codigo>: para fotos, traz as encadernações e estojos que combinam. */
export type ProdutoSaxDetalhe = ProdutoSax & {encadernacoes?: ProdutoSax[]; estojos?: ProdutoSax[]};

// ---------- OS ----------
export type OsProduto = {codigo: number; quantidade: number};
/** POST /os */
export type OsBody = {cliente: number; produtos: OsProduto[]; contrato?: string; observacoes?: string; chave_integracao?: string};
export type OsResposta = {
  os: number; pedido_id: number; cliente: {codigo: number; nome: string}; contrato?: string | null;
  /** id_item: item da produção (pasta do FTP e /upload_ftp). Não aparece no exemplo da doc; lido quando vier. */
  produtos: {codigo: number; descricao: string; quantidade: number; unitario: number; total: number; id_item?: number | null; item?: number | null}[];
  total_geral: number; repetida: boolean;
};
/** GET /os/<codigo> */
export type OsConsulta = {
  os: number; pedido_id: number | null; status: number; status_descricao: string; situacao: string;
  cliente: {codigo: number; nome: string}; contrato: string | null; observacoes: string | null;
  data_cadastro: string; previsao_entrega: string | null; total_geral: number;
  produtos: {codigo: number; descricao: string; quantidade: number; op: number | string | null; id_item?: number | null; item?: number | null}[];
};

// ---------- Pedido (fluxo de formandos) ----------
export type PedidoProduto = {codigo: string; quantidade_fotos: number; url?: string};
/** POST /pedido */
export type PedidoBody = {
  cliente_id?: number; nome_aluno: string; email_aluno: string; cpf_aluno: string;
  endereco_rua: string; endereco_logradouro: string; endereco_numero: string; endereco_complemento?: string;
  endereco_cep: string; endereco_bairro: string; endereco_cidade: string; endereco_estado: string;
  webhook?: string; codigo_formando?: string; produtos: PedidoProduto[];
};
export type PedidoResposta = {status: string; pedido_id: number};
/** GET /pedido/<id> */
export type PedidoConsulta = {id: number; cliente_id: number; nome_cliente: string; codigo_formando: string | null; nome_aluno: string; created: string; status: string; OS: string | null; OP: string | null};

// ---------- Fontes ----------
export type FonteVerificarBody = {codigos: string[]};
export type FonteVerificarResposta = {faltam: string[]};
export type Fonte = {codigo: string; familia: string; estilo: string; nome: string; formato: string; tamanho: number; so_gerar: boolean; nova?: boolean};

// ---------- Diagramação ----------
export type SituacaoDiagramacao = 'AGUARDANDO_FOTOS' | 'GERANDO' | 'AGUARDANDO_APROVACAO' | 'APROVADO' | 'CONCLUIDO' | 'ERRO' | 'ALTERACAO';
/**
 * POST /diagramacao/<id_item>. O formato interno de `projeto` (versão 2) e de `modelo`
 * não está totalmente documentado: a validar com a equipe da produção.
 */
export type DiagramacaoBody = {
  pasta: string;
  aprovacao: 'manual' | 'automatica';
  finalizar: boolean;
  projeto: {versao: 2; nome: string; fotos: unknown[]; paginas: unknown[]; medidas: {capa: {tipo: 'P'; id: number}}; [k: string]: unknown};
  modelo: Record<string, unknown>;
};
export type Diagramacao = {
  id: number; situacao: SituacaoDiagramacao | string; fotos_faltando: number; item: number; item_capa: number | null;
  aprovacao: 'MANUAL' | 'AUTOMATICA' | string; laminas: string[]; revisao: unknown[]; mensagem: string | null; token?: string;
  link?: string | null; link_validade?: string | null;
};

// ---------- Usuário ----------
export type UsuarioPerfil = {email: string; nome: string; tipo: number; ativo: boolean; perfis: {id: number; titulo: string}[]; funcoes: string[]; integracao_api: boolean; diagramacao: boolean};

// ---------- Webhook ----------
export type WebhookSituacao = 'Pedido Recebido' | 'Ordem de Producao Criada' | 'Em Producao' | 'Faturado' | 'Enviado' | 'Cancelado';
export type WebhookPayload = {pedido_id: number; cliente_id: number; nome_cliente: string; situacao: WebhookSituacao | string; localizador: string | null; os: string | number | null};
