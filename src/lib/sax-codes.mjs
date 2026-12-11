// Regras dos códigos SAX de cada produto do site (sem rede e sem banco).
// Usado pelo admin, pelo servidor (geração da OS) e por scripts/prepare-db.mjs.
//
// Álbum (e kit): 4 códigos de lâmina (500 g e 800 g, fosco e brilho) + capa:
//   - Anti-Risco: um código a cada 5 lâminas para cada gramatura (o dorso aumenta) → regra "cada_5"
//   - 1500 gramas: dois códigos, até 20 lâminas e de 21 a 40 → regra "faixas_1500"
//   - Acrílico, PS, Vidro: um código só por tamanho → regra "unica"
//   - Tecido: nenhum código de capa → regra "nenhuma"
// Estojo: 3 códigos (a definir). Acessório: 1 código.
// Os códigos começam em branco (null) e são preenchidos depois no admin.

export const CAPA_REGRAS = ['unica', 'cada_5', 'faixas_1500', 'nenhuma', 'personalizada'];
/** Gramaturas e acabamentos das lâminas: cada combinação tem um código na produção. */
export const GRAMATURAS = ['500 g', '800 g'];
export const ACABAMENTOS = ['Fosco', 'Brilho'];
/**
 * Limite temporário de lâminas por produto, enquanto a produção não tem a capa das quantidades maiores.
 * 22x30 1500 g: só existe a capa até 20 lâminas (2026-12-01).
 */
export const SHEET_LIMITS = {'album-22x30-1500-gramas': 20};
export const TIPOS = ['album', 'estojo', 'acessorio', 'kit'];
export const PARTES = ['lamina', 'capa', 'componente'];

const plain = value => String(value ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');

/** Tipo do produto no SAX a partir do tipo do site (album, case, accessory, kit). */
export function saxTipo(product) {
  const kind = product?.kind ?? 'album';
  if (kind === 'case') return 'estojo';
  if (kind === 'accessory') return 'acessorio';
  if (kind === 'kit') return 'kit';
  return 'album';
}

/** Regra de capa sugerida pela categoria/capa do produto. */
export function defaultCapaRegra(product) {
  const text = plain([product?.category, ...(product?.options?.covers ?? []), product?.id].join(' '));
  if (text.includes('antirrisco') || text.includes('antirisco')) return 'cada_5';
  if (text.includes('1500')) return 'faixas_1500';
  if (text.includes('tecido')) return 'nenhuma';
  return 'unica';
}

/** "25 lâminas" → 25. */
export function sheetNumber(value) {
  const n = Number.parseInt(String(value ?? ''), 10);
  return Number.isInteger(n) && n > 0 ? n : null;
}

/** Quantidades de lâminas oferecidas pelo produto, em ordem. */
export function sheetOptions(product) {
  const limit = SHEET_LIMITS[product?.id ?? ''] ?? Infinity;
  return [...new Set((product?.options?.sheets ?? []).map(sheetNumber).filter(n => n !== null && n <= limit))].sort((a, b) => a - b);
}

/** Mesma gramatura/acabamento, ignorando espaços, acentos e maiúsculas ("500g" = "500 g"). */
export const sameOption = (a, b) => plain(a) === plain(b);

const sizeLabel = product => product?.printSizes?.[0]?.label ?? product?.options?.sizes?.[0] ?? '';
const coverLabel = product => product?.options?.covers?.[0] ?? product?.category ?? '';

/** Faixas de capa para uma regra. Cada faixa: {laminasDe, laminasAte, rotulo}. */
export function capaRanges(product, regra) {
  const sheets = sheetOptions(product);
  const max = sheets.length ? sheets[sheets.length - 1] : null;
  const cover = coverLabel(product);
  if (regra === 'nenhuma') return [];
  if (regra === 'cada_5') {
    if (!sheets.length) return GRAMATURAS.map(g => ({laminasDe: null, laminasAte: null, gramatura: g, rotulo: `Capa ${cover} · ${g}`.trim()}));
    return GRAMATURAS.flatMap(g => sheets.map((n, i) => {
      const next = sheets[i + 1];
      const ate = next ? next - 1 : n + 4;
      return {laminasDe: n, laminasAte: ate, gramatura: g, rotulo: `Capa ${cover} · ${n} lâminas · ${g}`.trim()};
    }));
  }
  if (regra === 'faixas_1500') {
    const first = {laminasDe: 1, laminasAte: 20, rotulo: `Capa ${cover} · até 20 lâminas`.trim()};
    if (max !== null && max <= 20) return [first];
    const top = Math.max(max ?? 40, 21);
    return [first, {laminasDe: 21, laminasAte: top, rotulo: `Capa ${cover} · 21 a ${top} lâminas`.trim()}];
  }
  return [{laminasDe: null, laminasAte: null, rotulo: `Capa ${cover}`.trim()}];
}

/**
 * Espaços de código padrão de um produto (todos em branco).
 * Cada espaço: {parte, ordem, rotulo, laminasDe, laminasAte, codigo}.
 */
export function defaultSlots(product, regra = defaultCapaRegra(product)) {
  const tipo = saxTipo(product);
  if (tipo === 'estojo') return [1, 2, 3].map(ordem => ({parte: 'componente', ordem, rotulo: `Estojo · código ${ordem}`, laminasDe: null, laminasAte: null, gramatura: null, acabamento: null, codigo: null}));
  if (tipo === 'acessorio') return [{parte: 'componente', ordem: 1, rotulo: 'Código do acessório', laminasDe: null, laminasAte: null, gramatura: null, acabamento: null, codigo: null}];
  const size = sizeLabel(product);
  const laminas = GRAMATURAS.flatMap(g => ACABAMENTOS.map(a => ({g, a})))
    .map(({g, a}, i) => ({parte: 'lamina', ordem: i + 1, rotulo: `Lâmina ${size} · ${g} · ${a}`.trim(), laminasDe: null, laminasAte: null, gramatura: g, acabamento: a, codigo: null}));
  // Kit = álbum + estojo: o estojo entra como componente, junto com as lâminas e a capa.
  const estojo = tipo === 'kit' ? [{parte: 'componente', ordem: 1, rotulo: `Estojo ${size}`.trim(), laminasDe: null, laminasAte: null, gramatura: null, acabamento: null, codigo: null}] : [];
  return [
    ...laminas,
    ...capaRanges(product, regra === 'personalizada' ? 'unica' : regra).map((range, i) => ({parte: 'capa', ordem: i + 1, gramatura: null, acabamento: null, ...range, codigo: null})),
    ...estojo,
  ];
}

/**
 * Junta os espaços padrão com os já salvos, preservando os códigos digitados.
 * Na regra "personalizada" valem os espaços salvos de capa como estão.
 */
/** Identifica um espaço pelo que ele representa (parte, faixa de lâminas, gramatura, acabamento). */
export function slotKey(slot) {
  return `${slot.parte}:${slot.laminasDe ?? ''}-${slot.laminasAte ?? ''}:${plain(slot.gramatura)}:${plain(slot.acabamento)}`;
}

export function mergeSlots(product, regra, saved = []) {
  const defaults = defaultSlots(product, regra);
  const savedByKey = new Map(saved.map(slot => [slotKey(slot), slot]));
  const savedByOrder = new Map(saved.map(slot => [`${slot.parte}#${slot.ordem}`, slot]));
  const merged = defaults.map(slot => {
    // Lâminas e capas por gramatura só casam pela chave completa (nunca herdam o código de outra combinação).
    const exactOnly = slot.parte === 'lamina' || slot.gramatura;
    const match = savedByKey.get(slotKey(slot)) ?? (!exactOnly && (slot.parte !== 'capa' || regra === 'unica') ? savedByOrder.get(`${slot.parte}#${slot.ordem}`) : undefined);
    return match ? {...slot, rotulo: match.rotulo || slot.rotulo, codigo: match.codigo ?? null} : slot;
  });
  if (regra !== 'personalizada') return merged;
  const capas = saved.filter(slot => slot.parte === 'capa');
  return capas.length ? [...merged.filter(slot => slot.parte !== 'capa'), ...capas.map((slot, i) => ({...slot, ordem: i + 1}))] : merged;
}

/** Código SAX válido (inteiro positivo) ou null para "em branco". Lança erro se inválido. */
export function parseCodigo(value, label = 'o código') {
  if (value === null || value === undefined || String(value).trim() === '') return null;
  const n = Number(String(value).trim());
  if (!Number.isInteger(n) || n <= 0 || n > 2_000_000_000) throw new Error(`Informe um número válido para ${label}.`);
  return n;
}

/** Valida a lista de espaços enviada pelo admin. */
export function normalizeSlots(input, tipo) {
  if (!Array.isArray(input) || input.length > 40) throw new Error('Lista de códigos inválida.');
  const seen = new Set();
  return input.map(raw => {
    const parte = PARTES.includes(raw?.parte) ? raw.parte : null;
    const ordem = Number(raw?.ordem);
    if (!parte || !Number.isInteger(ordem) || ordem < 1 || ordem > 40) throw new Error('Espaço de código inválido.');
    if ((tipo === 'estojo' || tipo === 'acessorio') && parte !== 'componente') throw new Error('Estojos e acessórios usam só códigos de componente.');
    if (tipo === 'album' && parte === 'componente') throw new Error('Álbuns usam códigos de lâmina e capa.');
    const id = `${parte}#${ordem}`;
    if (seen.has(id)) throw new Error('Espaço de código repetido.');
    seen.add(id);
    const rotulo = String(raw?.rotulo ?? '').trim().slice(0, 80) || (parte === 'lamina' ? 'Lâmina' : parte === 'capa' ? 'Capa' : `Código ${ordem}`);
    const range = value => value === null || value === undefined || value === '' ? null : Number(value);
    const laminasDe = range(raw?.laminasDe), laminasAte = range(raw?.laminasAte);
    for (const n of [laminasDe, laminasAte]) if (n !== null && (!Number.isInteger(n) || n < 0 || n > 500)) throw new Error('Faixa de lâminas inválida.');
    if (laminasDe !== null && laminasAte !== null && laminasDe > laminasAte) throw new Error(`Faixa de lâminas invertida em “${rotulo}”.`);
    const option = (value, list) => {
      if (value === null || value === undefined || value === '') return null;
      const found = list.find(item => sameOption(item, value));
      if (!found) throw new Error(`Opção inválida em “${rotulo}”.`);
      return found;
    };
    const gramatura = parte === 'componente' ? null : option(raw?.gramatura, GRAMATURAS);
    const acabamento = parte === 'lamina' ? option(raw?.acabamento, ACABAMENTOS) : null;
    return {parte, ordem, rotulo, laminasDe: parte === 'capa' ? laminasDe : null, laminasAte: parte === 'capa' ? laminasAte : null, gramatura, acabamento, codigo: parseCodigo(raw?.codigo, `“${rotulo}”`)};
  });
}

/** Código da capa para uma quantidade de lâminas (ou null se não houver / estiver em branco). */
export function capaSlotFor(slots, sheets, gramatura = null) {
  const fits = slot => slot.parte === 'capa'
    && (slot.laminasDe === null || slot.laminasDe === undefined || sheets >= slot.laminasDe)
    && (slot.laminasAte === null || slot.laminasAte === undefined || sheets <= slot.laminasAte);
  const list = (slots ?? []).filter(fits);
  // Capa por gramatura (Anti-Risco): a da gramatura do pedido; senão a capa que vale para qualquer gramatura.
  return list.find(slot => slot.gramatura && gramatura && sameOption(slot.gramatura, gramatura))
    ?? list.find(slot => !slot.gramatura) ?? null;
}

/** Código da lâmina para a gramatura e o acabamento do pedido (ou o espaço único antigo, sem opções). */
export function laminaSlotFor(slots, gramatura, acabamento) {
  const laminas = (slots ?? []).filter(slot => slot.parte === 'lamina');
  return laminas.find(slot => slot.gramatura && slot.acabamento && sameOption(slot.gramatura, gramatura) && sameOption(slot.acabamento, acabamento))
    ?? laminas.find(slot => !slot.gramatura && !slot.acabamento) ?? null;
}

/** Quantos espaços ainda estão em branco. */
export function blankCount(slots) {
  return (slots ?? []).filter(slot => slot.codigo === null || slot.codigo === undefined).length;
}
