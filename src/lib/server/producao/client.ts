import 'server-only';
import {parseProducaoConfig, producaoErrorMessage, type ProducaoConfig} from './config';
import type {
  ClienteBody, ClienteResposta, ClienteSax, Diagramacao, DiagramacaoBody, Fonte, FonteVerificarResposta,
  OsBody, OsConsulta, OsResposta, PedidoBody, PedidoConsulta, PedidoResposta, ProdutoSax, ProdutoSaxDetalhe,
  TipoProduto, TokenResposta, UsuarioPerfil,
} from './types';

/**
 * Cliente HTTP da API da produção. Nunca registra tokens, senhas nem o cabeçalho x-access-token.
 * Atenção: com PRODUCAO_API_URL em http:// o token trafega sem criptografia (a administração avisa).
 */
const TIMEOUT_MS = 20_000;
/** O JWT vale 30 minutos; renovamos com folga. */
const JWT_LIFETIME_MS = 25 * 60_000;

export class ProducaoError extends Error {
  constructor(message: string, public status: number, public campo?: string) { super(message); this.name = 'ProducaoError'; }
}
export class ProducaoNotConfigured extends ProducaoError {
  constructor() { super('Produção não conectada. Configure PRODUCAO_API_URL e a credencial da integração.', 503); }
}

export function getProducaoConfig(): ProducaoConfig | null { return parseProducaoConfig(process.env); }
export function producaoConfigured() { return getProducaoConfig() !== null; }

let jwtCache: {key: string; token: string; expiresAt: number} | null = null;
let jwtPending: Promise<string> | null = null;

async function fetchWithTimeout(url: string, init: RequestInit) {
  try {
    return await fetch(url, {...init, cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(TIMEOUT_MS)});
  } catch (error) {
    const name = (error as Error)?.name;
    if (name === 'TimeoutError' || name === 'AbortError') throw new ProducaoError('A produção demorou mais de 20 segundos para responder.', 504);
    throw new ProducaoError('Não foi possível conectar ao servidor da produção.', 502);
  }
}

async function readJson(response: Response): Promise<unknown> {
  const text = await response.text();
  if (!text) return null;
  try { return JSON.parse(text); } catch { return {erro: undefined, raw: text.slice(0, 200)}; }
}

async function loginToken(config: ProducaoConfig, force = false): Promise<string> {
  if (config.auth.mode === 'token') return config.auth.token;
  const key = config.baseUrl + '|' + config.auth.email;
  if (!force && jwtCache && jwtCache.key === key && jwtCache.expiresAt > Date.now()) return jwtCache.token;
  if (jwtPending) return jwtPending;
  const {email, senha} = config.auth;
  jwtPending = (async () => {
    const response = await fetchWithTimeout(config.baseUrl + '/token', {
      method: 'POST', headers: {'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json'},
      body: new URLSearchParams({email, senha}).toString(),
    });
    const body = await readJson(response);
    if (!response.ok || !body || typeof (body as TokenResposta).token !== 'string') {
      jwtCache = null;
      throw new ProducaoError(response.status === 403
        ? 'Este usuário já tem um token de acesso cadastrado na produção: use PRODUCAO_API_TOKEN.'
        : 'Login da integração recusado pela produção: ' + producaoErrorMessage(response.status, body), response.status === 400 ? 401 : response.status);
    }
    jwtCache = {key, token: (body as TokenResposta).token, expiresAt: Date.now() + JWT_LIFETIME_MS};
    return jwtCache.token;
  })();
  try { return await jwtPending; } finally { jwtPending = null; }
}

type RequestOptions = {query?: Record<string, string | number | undefined>; json?: unknown; form?: FormData};

/** Faz a chamada autenticada; no modo login, renova o JWT e repete uma vez se a resposta for 401. */
export async function producaoFetch(method: string, path: string, options: RequestOptions = {}): Promise<Response> {
  const config = getProducaoConfig();
  if (!config) throw new ProducaoNotConfigured();
  const url = new URL(config.baseUrl + path);
  for (const [key, value] of Object.entries(options.query ?? {})) if (value !== undefined && value !== '') url.searchParams.set(key, String(value));
  const send = async (force: boolean) => {
    const token = await loginToken(config, force);
    const headers: Record<string, string> = {'x-access-token': token, Accept: 'application/json'};
    let body: BodyInit | undefined;
    if (options.json !== undefined) { headers['Content-Type'] = 'application/json'; body = JSON.stringify(options.json); }
    else if (options.form) body = options.form;
    return fetchWithTimeout(url.toString(), {method, headers, body});
  };
  let response = await send(false);
  if (response.status === 401 && config.auth.mode === 'login') { jwtCache = null; response = await send(true); }
  return response;
}

async function call<T>(method: string, path: string, options?: RequestOptions): Promise<{status: number; data: T}> {
  const response = await producaoFetch(method, path, options);
  const body = await readJson(response);
  if (!response.ok) {
    const campo = body && typeof body === 'object' && typeof (body as Record<string, unknown>).campo === 'string' ? String((body as Record<string, unknown>).campo) : undefined;
    throw new ProducaoError(producaoErrorMessage(response.status, body), response.status, campo);
  }
  return {status: response.status, data: body as T};
}

const seg = (value: string | number) => encodeURIComponent(String(value));

export const producao = {
  cadastrarCliente: (body: ClienteBody) => call<ClienteResposta>('POST', '/cliente', {json: body}).then(r => r.data),
  buscarClientes: (busca: string) => call<ClienteSax[]>('GET', '/clientes', {query: {busca}}).then(r => r.data),
  listarProdutos: (filtro: {tipo?: TipoProduto; busca?: string; ativos?: 0 | 1} = {}) => call<ProdutoSax[]>('GET', '/produtos', {query: filtro}).then(r => r.data),
  produto: (codigo: number) => call<ProdutoSaxDetalhe>('GET', '/produtos/' + seg(codigo)).then(r => r.data),
  criarOs: (body: OsBody) => call<OsResposta>('POST', '/os', {json: body}),
  consultarOs: (codigo: number) => call<OsConsulta>('GET', '/os/' + seg(codigo)).then(r => r.data),
  criarPedido: (body: PedidoBody) => call<PedidoResposta>('POST', '/pedido', {json: body}).then(r => r.data),
  consultarPedido: (id: number) => call<PedidoConsulta>('GET', '/pedido/' + seg(id)).then(r => r.data),
  verificarFontes: (codigos: string[]) => call<FonteVerificarResposta>('POST', '/fontes/verificar', {json: {codigos}}).then(r => r.data),
  enviarFonte: (arquivo: Blob, nome: string, soGerar = false) => {
    const form = new FormData(); form.set('arquivo', arquivo, nome); if (soGerar) form.set('so_gerar', '1');
    return call<Fonte>('POST', '/fontes', {form}).then(r => r.data);
  },
  listarFontes: () => call<Fonte[]>('GET', '/fontes').then(r => r.data),
  enviarDiagramacao: (idItem: number, body: DiagramacaoBody) => call<Diagramacao>('POST', '/diagramacao/' + seg(idItem), {json: body}).then(r => r.data),
  diagramacao: (id: number) => call<Diagramacao>('GET', '/diagramacao/' + seg(id)).then(r => r.data),
  diagramacoesDoItem: (idItem: number) => call<Diagramacao[]>('GET', '/diagramacao/item/' + seg(idItem)).then(r => r.data),
  aprovarDiagramacao: (id: number) => call<Diagramacao>('POST', '/diagramacao/' + seg(id) + '/aprovar').then(r => r.data),
  finalizarDiagramacao: (id: number) => call<unknown>('POST', '/diagramacao/' + seg(id) + '/finalizar').then(r => r.data),
  /** Prévia reduzida com marca d'água (CAPA.jpg, LAMINA01.jpg…). Devolve a resposta crua para repassar a imagem. */
  previaLamina: (id: number, arquivo: string, lado: number) => producaoFetch('GET', '/diagramacao/' + seg(id) + '/laminas/' + seg(arquivo), {query: {lado}}),
  /**
   * Registra os arquivos enviados pelo FTP (POST /upload_ftp/<id_item>/<tipo>). O corpo não está na doc:
   * mandamos a pasta e a lista de arquivos; confirmar o formato com a produção antes de ligar.
   */
  registrarUploadFtp: (idItem: number, tipo: string, body: {pasta: string; arquivos: {nome: string; bytes: number; sha256: string}[]}) =>
    call<unknown>('POST', '/upload_ftp/' + seg(idItem) + '/' + seg(tipo), {json: body}).then(r => r.data),
  perfilUsuario: (email: string) => call<UsuarioPerfil>('GET', '/usuario/perfil', {query: {email}}).then(r => r.data),
};
