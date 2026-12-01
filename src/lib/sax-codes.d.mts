export type SaxTipo = 'album' | 'estojo' | 'acessorio' | 'kit';
export type CapaRegra = 'unica' | 'cada_5' | 'faixas_1500' | 'personalizada';
export type SaxParte = 'lamina' | 'capa' | 'componente';
export type SaxSlot = {parte: SaxParte; ordem: number; rotulo: string; laminasDe: number | null; laminasAte: number | null; codigo: number | null};
export type ProductLike = {
  id?: string; kind?: string; category?: string;
  printSizes?: {label: string}[];
  options?: {sizes?: string[]; sheets?: string[]; covers?: string[]};
};

export const CAPA_REGRAS: CapaRegra[];
export const TIPOS: SaxTipo[];
export const PARTES: SaxParte[];
export function saxTipo(product: ProductLike | null | undefined): SaxTipo;
export function defaultCapaRegra(product: ProductLike | null | undefined): CapaRegra;
export function sheetNumber(value: unknown): number | null;
export function sheetOptions(product: ProductLike | null | undefined): number[];
export function capaRanges(product: ProductLike | null | undefined, regra: CapaRegra): {laminasDe: number | null; laminasAte: number | null; rotulo: string}[];
export function defaultSlots(product: ProductLike | null | undefined, regra?: CapaRegra): SaxSlot[];
export function mergeSlots(product: ProductLike | null | undefined, regra: CapaRegra, saved?: SaxSlot[]): SaxSlot[];
export function parseCodigo(value: unknown, label?: string): number | null;
export function normalizeSlots(input: unknown, tipo: SaxTipo): SaxSlot[];
export function capaSlotFor(slots: SaxSlot[] | null | undefined, sheets: number): SaxSlot | null;
export function blankCount(slots: SaxSlot[] | null | undefined): number;
