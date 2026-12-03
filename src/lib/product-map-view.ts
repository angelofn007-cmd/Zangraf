/** Regras da tela "Produtos do site ↔ SAX": tamanho, material, situação e filtros. Sem React, para poder testar. */
export type MapStatus = 'falta' | 'alerta' | 'conferir' | 'pronto';
type ViewCheck = {ok: boolean; issues: string[]} | null | undefined;
export type ViewMap = {
  laminaCodigo: number | null; capaCodigo: number | null; estojoCodigo: number | null; checkedAt: string | null;
  slots?: {codigo: number | null}[];
  snapshot: {checks?: {lamina: ViewCheck; capa: ViewCheck}; capaCombina?: boolean | null} | null;
};
export type ViewProduct = {name: string; kind: string; size: string | null; detail?: {category?: string}};

/** "Álbum 30 × 40 cm" → {w: 30, h: 40}. O nome vale quando o produto não tem tamanho (estojos). */
export function productSize(product: ViewProduct): {w: number; h: number; label: string} | null {
  const found = `${product.size ?? ''} ${product.name}`.match(/(\d+(?:[.,]\d+)?)\s*[×xX]\s*(\d+(?:[.,]\d+)?)/);
  if (!found) return null;
  const [w, h] = [found[1], found[2]].map(n => Number(n.replace(',', '.')));
  return w > 0 && h > 0 ? {w, h, label: `${found[1]} × ${found[2]}`} : null;
}

export const isBook = (kind: string) => kind !== 'case' && kind !== 'accessory';

/** Só há medida para conferir em álbum ou kit que já tem código de lâmina ou de capa. */
export const canCheck = (kind: string, map: ViewMap | undefined) => isBook(kind) && !!map && !!(map.laminaCodigo || map.capaCodigo);

/** Quantos códigos existem e quantos estão em branco. */
export function codeCount(map: ViewMap | undefined): {total: number; blank: number} {
  if (!map) return {total: 1, blank: 1};
  if (map.slots?.length) return {total: map.slots.length, blank: map.slots.filter(s => !s.codigo).length};
  const total = [map.laminaCodigo, map.capaCodigo, map.estojoCodigo].filter(Boolean).length;
  return total ? {total, blank: 0} : {total: 1, blank: 1};
}

export const hasAlert = (map: ViewMap | undefined) => map?.snapshot?.checks?.lamina?.ok === false || map?.snapshot?.checks?.capa?.ok === false || map?.snapshot?.capaCombina === false;

/** Um produto pode ter mais de um problema; "pronto" é não ter nenhum. */
export function mapStatuses(kind: string, map: ViewMap | undefined): MapStatus[] {
  const list: MapStatus[] = [];
  if (codeCount(map).blank) list.push('falta');
  if (hasAlert(map)) list.push('alerta');
  if (canCheck(kind, map) && !map?.checkedAt) list.push('conferir');
  return list.length ? list : ['pronto'];
}

export const KIND_LABELS: Record<string, string> = {album: 'Álbuns', kit: 'Kits', case: 'Estojos', accessory: 'Acessórios'};
/** Grupo do filtro de material: álbuns e kits pela categoria; o resto pelo tipo. */
export const productGroup = (product: ViewProduct) => isBook(product.kind)
  ? product.detail?.category || KIND_LABELS[product.kind] || 'Outros'
  : KIND_LABELS[product.kind];

export type MapFilters = {status: MapStatus | null; size: string | null; group: string | null; search: string};
export const NO_FILTERS: MapFilters = {status: null, size: null, group: null, search: ''};
export type ViewRow = {id: string; name: string; size: string | null; group: string; statuses: MapStatus[]; codes: string};
const plain = (text: string) => text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/×/g, 'x').replace(/(\d)\s*x\s*(\d)/g, '$1x$2');

/** `skip` ignora um filtro: serve para contar as opções dele considerando os outros. */
export function matchesFilters(row: ViewRow, f: MapFilters, skip?: 'status' | 'size' | 'group'): boolean {
  if (skip !== 'status' && f.status && !row.statuses.includes(f.status)) return false;
  if (skip !== 'size' && f.size && row.size !== f.size) return false;
  if (skip !== 'group' && f.group && row.group !== f.group) return false;
  const words = plain(f.search).split(/\s+/).filter(Boolean);
  const text = plain(`${row.name} ${row.id} ${row.codes}`);
  return words.every(word => text.includes(word));
}
