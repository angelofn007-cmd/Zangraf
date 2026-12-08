import 'server-only';
import {buildQuoteBody, parseCep, parseExtraPercent, parseQuoteResponse, PICKUP_OPTION, type PackageRule, type ShippingLine, type ShippingOption} from '@/lib/shipping';
import {SHIPPING_PACKAGES} from '@/lib/shipping-packages';

const FRENET_QUOTE_URL = 'https://api.frenet.com.br/shipping/quote';
const TIMEOUT_MS = 8000;
/** A mesma cotação vale por 10 minutos: o preço visto na entrega é o mesmo conferido ao finalizar. */
const CACHE_MS = 10 * 60 * 1000;
const CACHE_LIMIT = 300;

export type ShippingQuote =
  | {status: 'ok'; options: ShippingOption[]}
  /** Sem token/CEP de origem, ou produto sem caixa cadastrada: o frete fica a combinar com a equipe. */
  | {status: 'unavailable'}
  | {status: 'error'; message: string};

type Settings = {token: string; sellerCep: string; extraPercent: number};

export function shippingSettings(env: Record<string, string | undefined> = process.env): Settings | null {
  const token = env.FRENET_TOKEN?.trim(), sellerCep = parseCep(env.FRENET_CEP_ORIGEM);
  return token && sellerCep ? {token, sellerCep, extraPercent: parseExtraPercent(env.FRETE_ADICIONAL_PERCENTUAL)} : null;
}

const cache = new Map<string, {at: number; quote: ShippingQuote}>();

export async function quoteShipping(recipientCep: string, lines: readonly ShippingLine[], options: {
  env?: Record<string, string | undefined>; rules?: readonly PackageRule[]; fetcher?: typeof fetch; now?: number;
} = {}): Promise<ShippingQuote> {
  const settings = shippingSettings(options.env);
  const cep = parseCep(recipientCep);
  if (!settings) return {status: 'unavailable'};
  if (!cep) return {status: 'error', message: 'Confira o CEP de entrega.'};
  const body = buildQuoteBody(settings.sellerCep, cep, lines, options.rules ?? SHIPPING_PACKAGES);
  if (!body) return {status: 'unavailable'};

  const now = options.now ?? Date.now();
  const key = JSON.stringify([body, settings.extraPercent]);
  const hit = cache.get(key);
  if (hit && now - hit.at < CACHE_MS) return hit.quote;

  let quote: ShippingQuote;
  try {
    const response = await (options.fetcher ?? fetch)(FRENET_QUOTE_URL, {
      method: 'POST', cache: 'no-store', signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: {token: settings.token, Accept: 'application/json', 'Content-Type': 'application/json'},
      body: JSON.stringify(body),
    });
    if (!response.ok) {
      console.error('[frete] Frenet respondeu', response.status);
      return {status: 'error', message: 'Não conseguimos calcular o frete agora. Tente de novo em instantes.'};
    }
    const carriers = parseQuoteResponse(await response.json(), settings.extraPercent);
    // Retirada na Zangraf entra junto, sem custo; sem nenhuma transportadora, o frete segue "a combinar".
    quote = {status: 'ok', options: carriers.length ? [...carriers, PICKUP_OPTION] : []};
  } catch (error) {
    console.error('[frete] Falha ao consultar a Frenet:', error instanceof Error ? error.name : 'erro');
    return {status: 'error', message: 'Não conseguimos calcular o frete agora. Tente de novo em instantes.'};
  }
  // Só guarda respostas boas; erros tentam de novo na próxima vez.
  if (cache.size >= CACHE_LIMIT) for (const [k, v] of cache) if (now - v.at >= CACHE_MS || cache.size >= CACHE_LIMIT) cache.delete(k);
  cache.set(key, {at: now, quote});
  return quote;
}
