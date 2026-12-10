/**
 * Frete pela Frenet (POST https://api.frenet.com.br/shipping/quote).
 * Funções puras: sem rede nem banco. O servidor (lib/server/shipping.ts) chama a Frenet.
 */
import type {Configuration, Product, ProductKind} from './products';
import {usesAlbumLayout} from './products';

/** Caixa pronta para envio (produto + embalagem). Peso em kg e medidas em cm, como a Frenet pede. */
export type ShippingPackage = {weightKg: number; heightCm: number; widthCm: number; lengthCm: number};

/**
 * Regra de caixa. A primeira regra que combina com o item vale.
 * Campos de filtro vazios valem para todos: `{kind:'album', size:'24 × 30 cm'}` vale para todo álbum 24 × 30.
 * Para álbuns, `perSheetKg` e `perSheetCm` somam peso e altura por lâmina.
 */
export type PackageRule = ShippingPackage & {
  productId?: string; kind?: ProductKind; size?: string; stock?: string;
  perSheetKg?: number; perSheetCm?: number;
};

/** Opção que o cliente escolhe. `priceCents` já inclui o adicional da Zangraf. */
export type ShippingOption = {
  code: string; carrier: string; service: string; days: number | null;
  priceCents: number; frenetCents: number; extraCents: number;
};

export type ShippingLine = {product: Product; configuration: Configuration; quantity: number; amountCents: number};

/** Adicional da Zangraf sobre cada opção de frete, em porcentagem do valor da Frenet. Padrão: 20%. */
export const DEFAULT_SHIPPING_EXTRA_PERCENT = 20;

export function parseExtraPercent(value: string | undefined): number {
  if (value === undefined || value.trim() === '') return DEFAULT_SHIPPING_EXTRA_PERCENT;
  const percent = Number(value.trim().replace('%', '').replace(',', '.'));
  return Number.isFinite(percent) && percent >= 0 && percent <= 100 ? percent : DEFAULT_SHIPPING_EXTRA_PERCENT;
}

/** Quanto o adicional soma a um frete, arredondado para o centavo. */
export const shippingExtraCents = (frenetCents: number, percent: number) => Math.round(frenetCents * percent / 100);

export function parseCep(value: string | undefined): string | null {
  const digits = (value ?? '').replace(/\D/g, '');
  return digits.length === 8 && !/^0{8}$/.test(digits) ? digits : null;
}

const positive = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n > 0;
const kindOf = (product: Product): ProductKind => product.kind ?? 'album';
const same = (a: string, b: string) => a.replace(/\s+/g, ' ').trim().toLowerCase() === b.replace(/\s+/g, ' ').trim().toLowerCase();

/** Caixa do item conforme a tabela, ou null quando falta regra (o frete fica "a confirmar"). */
export function packageFor(product: Product, configuration: Configuration, rules: readonly PackageRule[]): ShippingPackage | null {
  const rule = rules.find(r =>
    (!r.productId || r.productId === product.id) && (!r.kind || r.kind === kindOf(product)) &&
    (!r.size || same(r.size, configuration.size)) && (!r.stock || same(r.stock, configuration.stock ?? '')));
  if (!rule || ![rule.weightKg, rule.heightCm, rule.widthCm, rule.lengthCm].every(positive)) return null;
  const sheets = usesAlbumLayout(product) ? Number.parseInt(configuration.sheets, 10) || 0 : 0;
  const pkg = {
    weightKg: rule.weightKg + sheets * (rule.perSheetKg ?? 0),
    heightCm: rule.heightCm + sheets * (rule.perSheetCm ?? 0),
    widthCm: rule.widthCm, lengthCm: rule.lengthCm,
  };
  return Object.values(pkg).every(positive) ? pkg : null;
}

export type FrenetQuoteBody = {
  SellerCEP: string; RecipientCEP: string; ShipmentInvoiceValue: number; RecipientCountry: 'BR';
  ShippingItemArray: {Weight: number; Height: number; Width: number; Length: number; Quantity: number; SKU: string; isFragile: boolean}[];
};

/** Tamanho sem depender da orientação: "34 × 24 cm" e "24 × 34 cm" viram "24x34". */
const sizeKey = (size: string) => (size.match(/\d+(?:[.,]\d+)?/g) ?? []).map(n => Number(n.replace(',', '.'))).sort((a, b) => a - b).join('x');

/**
 * Estojos que viajam dentro da caixa de um álbum do mesmo tamanho (no máximo um por álbum).
 * Devolve quantos estojos de cada linha vão junto e, por linha de álbum, quantos estojos ela leva e o peso de cada um
 * (o peso do estojo soma no peso da caixa do álbum; a caixa é a mesma).
 */
function casesInsideAlbums(lines: readonly ShippingLine[], rules: readonly PackageRule[]) {
  const albums = new Map<string, number>();
  for (const line of lines) if (kindOf(line.product) === 'album') albums.set(sizeKey(line.configuration.size), (albums.get(sizeKey(line.configuration.size)) ?? 0) + line.quantity);
  const inside = new Map<number, number>();
  const weights = new Map<string, number[]>();
  lines.forEach((line, index) => {
    if (kindOf(line.product) !== 'case') return;
    const key = sizeKey(line.configuration.size), free = albums.get(key) ?? 0, n = Math.min(free, line.quantity);
    if (n <= 0) return;
    inside.set(index, n); albums.set(key, free - n);
    const weight = packageFor(line.product, line.configuration, rules)?.weightKg ?? 0;
    weights.set(key, [...(weights.get(key) ?? []), ...Array(n).fill(weight)]);
  });
  return {inside, weights};
}

/** Corpo da cotação, ou null se algum item não tem caixa cadastrada. */
export function buildQuoteBody(sellerCep: string, recipientCep: string, lines: readonly ShippingLine[], rules: readonly PackageRule[]): FrenetQuoteBody | null {
  const items: FrenetQuoteBody['ShippingItemArray'] = [];
  let invoiceCents = 0;
  const {inside, weights} = casesInsideAlbums(lines, rules);
  const push = (pkg: ShippingPackage, quantity: number, sku: string, extraKg = 0) => items.push({
    Weight: Math.round((pkg.weightKg + extraKg) * 1000) / 1000,
    Height: Math.ceil(pkg.heightCm * 10) / 10, Width: Math.ceil(pkg.widthCm * 10) / 10, Length: Math.ceil(pkg.lengthCm * 10) / 10,
    Quantity: quantity, SKU: sku, isFragile: false,
  });
  for (const [index, line] of lines.entries()) {
    if (!Number.isInteger(line.quantity) || line.quantity < 1) return null;
    invoiceCents += line.amountCents * line.quantity;
    const quantity = line.quantity - (inside.get(index) ?? 0);
    if (quantity === 0) continue;
    const pkg = packageFor(line.product, line.configuration, rules);
    if (!pkg) return null;
    if (kindOf(line.product) !== 'album') { push(pkg, quantity, line.product.id); continue; }
    // Álbuns que levam estojo dentro: uma caixa por álbum com o peso do estojo somado; os outros, sem.
    const cases = weights.get(sizeKey(line.configuration.size)) ?? [];
    const withCase = cases.splice(0, Math.min(quantity, cases.length));
    for (const weight of withCase) push(pkg, 1, line.product.id, weight);
    if (quantity > withCase.length) push(pkg, quantity - withCase.length, line.product.id);
  }
  if (!items.length) return null;
  return {SellerCEP: sellerCep, RecipientCEP: recipientCep, ShipmentInvoiceValue: invoiceCents / 100, RecipientCountry: 'BR', ShippingItemArray: items};
}

/** 12.34, "12.34", "12,34", "1.234,56" ou "1,234.56" → centavos. */
export function priceToCents(value: unknown): number | null {
  let n = NaN;
  if (typeof value === 'number') n = value;
  else if (typeof value === 'string') {
    const t = value.trim();
    if (/^\d+([.,]\d{1,2})?$/.test(t)) n = Number(t.replace(',', '.'));
    // Milhar só com centavos explícitos: "1.234" sozinho é ambíguo e fica de fora.
    else if (/^\d{1,3}(\.\d{3})+,\d{1,2}$/.test(t)) n = Number(t.replace(/\./g, '').replace(',', '.'));
    else if (/^\d{1,3}(,\d{3})+\.\d{1,2}$/.test(t)) n = Number(t.replace(/,/g, ''));
  }
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : null;
}

/** Lê ShippingSevicesArray (assim mesmo, com o erro de grafia da Frenet). Opções com erro ficam de fora. */
export function parseQuoteResponse(json: unknown, extraPercent: number): ShippingOption[] {
  const list = json && typeof json === 'object' ? (json as Record<string, unknown>).ShippingSevicesArray : null;
  if (!Array.isArray(list)) return [];
  const options: ShippingOption[] = [];
  for (const raw of list) {
    if (!raw || typeof raw !== 'object') continue;
    const s = raw as Record<string, unknown>;
    if (s.Error === true || s.Error === 'true') continue;
    const code = typeof s.ServiceCode === 'string' ? s.ServiceCode.trim() : typeof s.ServiceCode === 'number' ? String(s.ServiceCode) : '';
    const frenetCents = priceToCents(s.ShippingPrice);
    if (!/^[-\w.]{1,40}$/.test(code) || code === PICKUP_CODE || frenetCents === null || options.some(o => o.code === code)) continue;
    const days = Number.parseInt(String(s.DeliveryTime ?? ''), 10);
    const extraCents = shippingExtraCents(frenetCents, extraPercent);
    const text = (v: unknown, fallback: string) => typeof v === 'string' && v.trim() ? v.trim().slice(0, 60) : fallback;
    options.push({
      code, carrier: text(s.Carrier, 'Transportadora'), service: text(s.ServiceDescription, code),
      days: Number.isInteger(days) && days > 0 ? days : null,
      frenetCents, extraCents, priceCents: frenetCents + extraCents,
    });
  }
  return options.sort((a, b) => a.priceCents - b.priceCents || (a.days ?? 99) - (b.days ?? 99));
}

/** Retirada na Zangraf: sem custo, sem transportadora. Sempre oferecida junto com as opções da Frenet. */
export const PICKUP_CODE = 'retirada';
export const PICKUP_OPTION: ShippingOption = {code: PICKUP_CODE, carrier: 'Zangraf', service: 'Retirar na Zangraf', days: null, priceCents: 0, frenetCents: 0, extraCents: 0};
export const isPickup = (option: Pick<ShippingOption, 'code'> | null | undefined) => option?.code === PICKUP_CODE;

/** Prazo de produção da Zangraf, em dias úteis. O prazo do frete conta a partir daqui. */
export const PRODUCTION_DAYS = 20;

export function deliveryTimeLabel(days: number | null) {
  return days === null ? 'Prazo informado na confirmação' : `Até ${days} ${days === 1 ? 'dia útil' : 'dias úteis'}`;
}

/** Texto curto para o admin e para a OS: "SEDEX (Correios) · R$ 25,90 · até 3 dias úteis". */
export function shippingSummary(option: Pick<ShippingOption, 'code' | 'service' | 'carrier' | 'priceCents' | 'days'>) {
  if (isPickup(option)) return `Retirar na Zangraf · sem custo · pronto em até ${PRODUCTION_DAYS} dias úteis, avisamos quando estiver pronto`;
  const price = (option.priceCents / 100).toLocaleString('pt-BR', {style: 'currency', currency: 'BRL'});
  return `${option.service} (${option.carrier}) · ${price} · ${deliveryTimeLabel(option.days).toLowerCase()}`;
}
