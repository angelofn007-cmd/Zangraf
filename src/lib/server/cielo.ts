import 'server-only';
import {cieloHosts, parseCieloConfig, type CieloConfig} from '@/lib/cielo-rules';

/** Erro de comunicação com a Cielo. `unknown` = não sabemos se a cobrança aconteceu (tempo esgotado, rede caiu). */
export class CieloError extends Error {
  constructor(message: string, public status: number | null, public unknown = false, public details: unknown = null) { super(message); }
}

export function getCieloConfig(): CieloConfig | null { return parseCieloConfig(process.env); }
export function cieloConfigured() { return getCieloConfig() !== null; }

async function call(url: string, init: RequestInit & {timeoutMs?: number}): Promise<unknown> {
  const {timeoutMs = 30_000, ...rest} = init;
  let response: Response;
  try {
    response = await fetch(url, {...rest, cache: 'no-store', signal: AbortSignal.timeout(timeoutMs)});
  } catch (error) {
    // Sem resposta: para uma venda, a Cielo pode ter cobrado. Quem chama confere depois pelo número do pedido.
    throw new CieloError(`A Cielo não respondeu (${(error as Error).name}).`, null, true);
  }
  const text = await response.text();
  let body: unknown = null;
  try { body = text ? JSON.parse(text) : null; } catch { body = text.slice(0, 300); }
  if (!response.ok) {
    const first = Array.isArray(body) ? body[0] as {Code?: number; Message?: string} | undefined : undefined;
    const message = first?.Message ? `Cielo ${first.Code ?? ''}: ${first.Message}`.trim() : `A Cielo recusou a chamada (HTTP ${response.status}).`;
    throw new CieloError(message, response.status, response.status >= 500, body);
  }
  return body;
}

const merchantHeaders = (cfg: CieloConfig) => ({'Content-Type': 'application/json', Accept: 'application/json', MerchantId: cfg.merchantId, MerchantKey: cfg.merchantKey});
const basic = (id: string, secret: string) => 'Basic ' + Buffer.from(`${id}:${secret}`).toString('base64');

/**
 * Chave de uso único para o navegador mandar o cartão direto para a Cielo (Silent Order Post).
 * Vale 20 minutos e só serve para criar um PaymentToken.
 */
export async function sopAccessToken(cfg: CieloConfig): Promise<string> {
  if (!cfg.sop) throw new CieloError('Formulário de cartão não configurado.', null);
  const hosts = cieloHosts(cfg.environment);
  const oauth = await call(hosts.oauth, {
    method: 'POST', timeoutMs: 15_000,
    headers: {Authorization: basic(cfg.sop.clientId, cfg.sop.clientSecret), 'Content-Type': 'application/x-www-form-urlencoded'},
    body: 'grant_type=client_credentials',
  }) as {access_token?: string};
  if (!oauth?.access_token) throw new CieloError('A Cielo não devolveu a autorização do formulário de cartão.', null);
  const token = await call(hosts.sopToken, {
    method: 'POST', timeoutMs: 15_000,
    headers: {MerchantId: cfg.merchantId, Authorization: `Bearer ${oauth.access_token}`, 'Content-Type': 'application/json'},
  }) as {AccessToken?: string};
  if (!token?.AccessToken) throw new CieloError('A Cielo não devolveu a chave do formulário de cartão.', null);
  return token.AccessToken;
}

/** Chave para a autenticação 3DS no navegador (obrigatória no débito). */
export async function threeDsAccessToken(cfg: CieloConfig): Promise<string> {
  if (!cfg.threeDs) throw new CieloError('Autenticação 3DS não configurada.', null);
  const result = await call(cieloHosts(cfg.environment).mpiToken, {
    method: 'POST', timeoutMs: 15_000,
    headers: {Authorization: basic(cfg.threeDs.clientId, cfg.threeDs.clientSecret), 'Content-Type': 'application/json'},
    body: JSON.stringify({EstablishmentCode: cfg.threeDs.establishmentCode, MerchantName: cfg.threeDs.merchantName, MCC: cfg.threeDs.mcc}),
  }) as {access_token?: string};
  if (!result?.access_token) throw new CieloError('A Cielo não devolveu a chave da autenticação do banco.', null);
  return result.access_token;
}

export type CieloPayment = {
  PaymentId?: string; Status?: number; ReturnCode?: string; ReturnMessage?: string; Amount?: number; Installments?: number;
  Type?: string; QrCodeBase64Image?: string; QrCodeString?: string; ProofOfSale?: string; AuthorizationCode?: string;
  CreditCard?: {Brand?: string; CardNumber?: string}; DebitCard?: {Brand?: string; CardNumber?: string};
  ExternalAuthentication?: {Eci?: string}; Authentication?: {Eci?: string};
};
export type CieloSale = {MerchantOrderId?: string; Payment?: CieloPayment};

/** Cria a venda (cartão ou Pix). */
export async function createSale(cfg: CieloConfig, body: unknown): Promise<CieloSale> {
  return await call(`${cieloHosts(cfg.environment).api}/1/sales/`, {method: 'POST', headers: merchantHeaders(cfg), body: JSON.stringify(body), timeoutMs: 40_000}) as CieloSale;
}

/** Consulta a venda pelo PaymentId. */
export async function querySale(cfg: CieloConfig, paymentId: string): Promise<CieloSale> {
  if (!/^[0-9a-f-]{36}$/i.test(paymentId)) throw new CieloError('Pagamento inválido.', 400);
  return await call(`${cieloHosts(cfg.environment).query}/1/sales/${paymentId}`, {method: 'GET', headers: merchantHeaders(cfg), timeoutMs: 15_000}) as CieloSale;
}

/** PaymentIds criados com um número de pedido (para descobrir o resultado quando a venda não respondeu a tempo). */
export async function paymentIdsByOrder(cfg: CieloConfig, merchantOrderId: string): Promise<string[]> {
  if (!/^[A-Za-z0-9]{1,50}$/.test(merchantOrderId)) return [];
  try {
    const result = await call(`${cieloHosts(cfg.environment).query}/1/sales?merchantOrderId=${merchantOrderId}`, {method: 'GET', headers: merchantHeaders(cfg), timeoutMs: 15_000}) as {Payments?: {PaymentId?: string}[]};
    return (result?.Payments ?? []).map(p => p.PaymentId).filter((id): id is string => typeof id === 'string');
  } catch (error) {
    if (error instanceof CieloError && error.status === 404) return [];
    throw error;
  }
}
