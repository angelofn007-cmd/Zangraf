import {usesAlbumLayout,usesDiagrammer} from './products';
import {parseProduct} from './product-validation';
import {products, displayProductText, type Configuration, type Product} from './products';
import {ALBUM_SHEET_OPTIONS, ALBUM_STOCK_OPTIONS} from './album-options';
import {productPrice} from './pricing';

export type CartItem = {id: string; productId: string; configuration: Configuration; quantity: number; product?: Product; layoutProjectId?: string; /** Última alteração (ISO). */ touchedAt?: string};
/** Itens do carrinho ficam guardados por este número de dias sem alteração. */
export const CART_LIFETIME_DAYS = 15;
export const CART_KEY = 'zangraf-cart-v1';

export function validConfiguration(productId: string, value: Configuration, snapshot?: Product) {
 const product = snapshot || products.find(item => item.id === productId);
 if (!product || !value || typeof value !== 'object') return false;
 const sizes = product.printSizes?.length ? product.printSizes.map(size => size.label) : product.options.sizes;
 const album = usesAlbumLayout(product);
 if(value.stock !== undefined && (!album || !ALBUM_STOCK_OPTIONS.includes(value.stock))) return false;
 const lists = {size: sizes, sheets: album ? [...ALBUM_SHEET_OPTIONS, ...product.options.sheets] : product.options.sheets, cover: product.options.covers, finish: product.options.finishes};
 return (['size', 'sheets', 'cover', 'finish'] as const).every(key => typeof value[key] === 'string' && (lists[key].length ? lists[key].map(displayProductText).includes(displayProductText(value[key])) : value[key] === ''));
}

/**
 * O carrinho fica no localStorage (sobrevive ao fechar a aba, como os projetos no IndexedDB).
 * Versões antigas guardavam no sessionStorage: o conteúdo é migrado uma vez.
 */
function migrateLegacyCart() {
 try {
  if (typeof sessionStorage === 'undefined') return;
  const legacy = sessionStorage.getItem(CART_KEY);
  if (legacy === null) return;
  const current = localStorage.getItem(CART_KEY);
  if (!current) localStorage.setItem(CART_KEY, legacy);
  else {
   const a = JSON.parse(current), b = JSON.parse(legacy);
   if (Array.isArray(a) && Array.isArray(b)) {
    const ids = new Set(a.map((item: {id?: unknown}) => item?.id));
    localStorage.setItem(CART_KEY, JSON.stringify([...a, ...b.filter((item: {id?: unknown}) => !ids.has(item?.id))]));
   }
  }
  sessionStorage.removeItem(CART_KEY);
 } catch { /* Sem armazenamento de sessão ou conteúdo antigo inválido: segue com o localStorage. */ }
}

export function readCart(): CartItem[] {
 migrateLegacyCart();
 const stored = localStorage.getItem(CART_KEY);
 let raw: unknown;
 try {raw = JSON.parse(stored || '[]');} catch {return [];}
 if (!Array.isArray(raw)) return [];
 const items = raw.filter((item): item is CartItem => !!item && typeof item.id === 'string' && validSnapshot(item) && validConfiguration(item.productId, item.configuration, item.product) && Number.isInteger(item.quantity) && item.quantity >= 1 && item.quantity <= 99);
 return expireCart(items);
}

/** Tira itens parados há mais de 15 dias. Item antigo sem data começa a contar hoje. */
function expireCart(items: CartItem[]): CartItem[] {
 const now = Date.now(), limit = now - CART_LIFETIME_DAYS * 24 * 60 * 60 * 1000;
 let changed = false;
 const kept: CartItem[] = [];
 for (const item of items) {
  const touched = Date.parse(item.touchedAt || '');
  if (!Number.isFinite(touched)) { changed = true; kept.push({...item, touchedAt: new Date(now).toISOString()}); }
  else if (touched > limit) kept.push(item);
  else changed = true;
 }
 if (changed) try { localStorage.setItem(CART_KEY, JSON.stringify(kept)); } catch { /* sem espaço: tenta na próxima leitura */ }
 return kept;
}

export function writeCart(items: CartItem[]) {
 // Só o item que mudou renova o prazo; os outros mantêm a data.
 let before: CartItem[] = [];
 try { const raw = JSON.parse(localStorage.getItem(CART_KEY) || '[]'); if (Array.isArray(raw)) before = raw; } catch { /* conteúdo antigo inválido */ }
 const key = (item: CartItem) => JSON.stringify([item.configuration, item.quantity, item.layoutProjectId]);
 const now = new Date().toISOString();
 items = items.map(item => { const old = before.find(entry => entry?.id === item.id); return {...item, touchedAt: old?.touchedAt && key(old) === key(item) ? old.touchedAt : now}; });
 localStorage.setItem(CART_KEY, JSON.stringify(items));
 if (typeof window !== 'undefined') window.dispatchEvent(new Event('zangraf-cart-change'));
}

function validSnapshot(item: CartItem) {
 if (!item.product) return true;
 try {return parseProduct(item.product).id === item.productId;} catch {return false;}
}

export function addToCart(productOrId: string | Product, configuration: Configuration, options: {separate?: boolean} = {}): string {
 const product = typeof productOrId === 'string' ? products.find(item => item.id === productOrId) : parseProduct(productOrId);
 const productId = typeof productOrId === 'string' ? productOrId : productOrId.id;
 if (!product || !validConfiguration(productId, configuration, product)) throw new Error('Confira as opções escolhidas antes de continuar.');
 const cart = readCart();
 const match = !options.separate && cart.find(item => item.productId === productId && !item.layoutProjectId && (['size', 'sheets', 'cover', 'finish', 'stock'] as const).every(key => item.configuration[key] === configuration[key]));
 let id: string;
 if (match) {
  if (match.quantity >= 99) throw new Error('Você chegou ao limite de 99 unidades deste item.');
  match.quantity += 1;
  id = match.id;
 } else {
  id = crypto.randomUUID();
  cart.push({id, productId, product, configuration, quantity: 1});
 }
 writeCart(cart);
 return id;
}

/** Tira do carrinho o vínculo com projetos que foram excluídos; o item continua, sem a personalização. */
export function unlinkProjects(ids: string[]) {
  if (!ids.length) return;
  const cart = readCart();
  if (!cart.some(item => item.layoutProjectId && ids.includes(item.layoutProjectId))) return;
  writeCart(cart.map(item => item.layoutProjectId && ids.includes(item.layoutProjectId) ? {...item, layoutProjectId: undefined} : item));
}

/**
 * Recoloca no carrinho o produto de um álbum salvo cujo item foi removido (ou que veio de outra aba antiga).
 * Usa o mesmo id de item que o projeto guarda, para o vínculo continuar valendo. Devolve o id ou null.
 */
export function restoreProjectItem(product: Product, project: {id: string; cartItemId?: string; productId?: string; configuration?: Configuration}): string | null {
 if (!project.productId || !project.configuration || product.id !== project.productId) return null;
 let snapshot: Product;
 try {snapshot = parseProduct(product);} catch {return null;}
 if (!validConfiguration(product.id, project.configuration, snapshot)) return null;
 const cart = readCart();
 const existing = cart.find(item => item.layoutProjectId === project.id || (project.cartItemId && item.id === project.cartItemId));
 if (existing) return existing.id;
 const id = project.cartItemId || crypto.randomUUID();
 cart.push({id, productId: product.id, product: snapshot, configuration: project.configuration, quantity: 1, layoutProjectId: project.id});
 writeCart(cart);
 return id;
}

/** Catálogo atual do servidor (preços e opções vigentes). Sem conexão, usa o catálogo embutido. */
export async function fetchCatalog(): Promise<Product[]> {
 try {
  const response = await fetch('/api/catalogo', {cache: 'no-store'});
  if (!response.ok) return products;
  const data = await response.json();
  if (!Array.isArray(data?.products)) return products;
  return data.products.flatMap((value: unknown) => {try {return [parseProduct(value)];} catch {return [];}});
 } catch {return products;}
}

/**
 * Atualiza a cópia do produto guardada em cada item com a versão do catálogo, mantendo o mesmo id de item
 * (o vínculo com o álbum continua). Itens cuja configuração deixou de existir mantêm a cópia antiga e
 * ficam marcados pelo cartIssues. Devolve a lista nova e se algo mudou.
 */
export function refreshCartProducts(items: CartItem[], catalog: Product[]): {items: CartItem[]; changed: boolean} {
 let changed = false;
 const next = items.map(item => {
  const fresh = catalog.find(product => product.id === item.productId);
  if (!fresh || !validConfiguration(item.productId, item.configuration, fresh)) return item;
  if (item.product && JSON.stringify(item.product) === JSON.stringify(fresh)) return item;
  changed = true;
  return {...item, product: fresh};
 });
 return {items: next, changed};
}

export type CartIssue = 'unavailable' | 'no-price' | 'needs-design';
export type CartLine = {item: CartItem; product?: Product; unitCents: number | null; lineCents: number | null; issue?: CartIssue};
export type CartTotals = {lines: CartLine[]; quantity: number; subtotalCents: number; quoted: number; blocked: boolean};

/** Totais do carrinho e o que impede finalizar (mesmas regras do envio do pedido). Use no carrinho e no pagamento. */
export function cartTotals(items: CartItem[], catalog: Product[] = products): CartTotals {
 const lines = items.map((item): CartLine => {
  const product = item.product || catalog.find(entry => entry.id === item.productId);
  if (!product) return {item, unitCents: null, lineCents: null, issue: 'unavailable'};
  const unitCents = productPrice(product, item.configuration);
  const issue: CartIssue | undefined = unitCents === null ? 'no-price' : usesDiagrammer(product) && !item.layoutProjectId ? 'needs-design' : undefined;
  return {item, product, unitCents, lineCents: unitCents === null ? null : unitCents * item.quantity, issue};
 });
 return {
  lines,
  quantity: items.reduce((sum, item) => sum + item.quantity, 0),
  subtotalCents: lines.reduce((sum, line) => sum + (line.lineCents ?? 0), 0),
  quoted: lines.filter(line => line.unitCents === null).length,
  blocked: lines.some(line => line.issue),
 };
}
