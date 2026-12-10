import type {PackageRule} from './shipping';

/**
 * Peso e caixa de cada produto para a cotação da Frenet (peso em kg, medidas em cm, já com a embalagem).
 * A primeira regra que combina vale; ponha as mais específicas primeiro.
 *
 * Tabela da Zangraf (2026-12-10): peso da capa mais pesada de cada tamanho + peso de uma lâmina × número de
 * lâminas. Vale para todas as capas e para todas as lâminas (500 g ou 800 g, brilho ou fosca).
 * Ex.: 24 × 34 com 20 lâminas = 0,65 + 20 × 0,05347 = 1,7194 kg.
 * Caixa: o tamanho do álbum + 5 cm de cada lado (10 cm a mais na largura e no comprimento), 15 cm de altura.
 * Álbuns de vidro 30 × 30 e 30 × 40: 17 kg fixos, qualquer quantidade de lâminas (regra de 2026-12-08, mantida).
 * Estojo: 1,5 kg cada (provisório, até a equipe passar as medidas). O estojo comprado junto com um álbum do
 * mesmo tamanho vai na caixa do álbum e soma o peso dele (veja buildQuoteBody).
 */
const SHEETS: Record<string, {capa: number; lamina: number; w: number; l: number}> = {
  '22 × 30 cm': {capa: 0.6, lamina: 0.03755, w: 22, l: 30},
  '24 × 24 cm': {capa: 0.65, lamina: 0.03755, w: 24, l: 24},
  '24 × 30 cm': {capa: 0.6, lamina: 0.05347, w: 24, l: 30},
  '24 × 34 cm': {capa: 0.65, lamina: 0.05347, w: 24, l: 34},
  // A tabela traz 6,5 na capa do 30 × 22; os outros tamanhos ficam entre 0,6 e 0,75, então foi lido como 0,65.
  '30 × 22 cm': {capa: 0.65, lamina: 0.04528, w: 30, l: 22},
  '30 × 30 cm': {capa: 0.65, lamina: 0.08137, w: 30, l: 30},
  '30 × 40 cm': {capa: 0.75, lamina: 0.08137, w: 30, l: 40},
  '34 × 24 cm': {capa: 0.6, lamina: 0.06837, w: 34, l: 24},
};
export const CASE_WEIGHT_KG = 1.5;
const MARGIN_CM = 5;

const box = (w: number, l: number) => ({widthCm: w + 2 * MARGIN_CM, lengthCm: l + 2 * MARGIN_CM, heightCm: 15});

export const SHIPPING_PACKAGES: readonly PackageRule[] = [
  {productId: 'album-30x30-vidro', weightKg: 17, widthCm: 40, lengthCm: 40, heightCm: 20},
  {productId: 'album-30x40-vidro', weightKg: 17, widthCm: 40, lengthCm: 50, heightCm: 20},
  ...Object.entries(SHEETS).map(([size, t]): PackageRule => ({kind: 'album', size, weightKg: t.capa, perSheetKg: t.lamina, ...box(t.w, t.l)})),
  ...Object.entries(SHEETS).map(([size, t]): PackageRule => ({kind: 'case', size, weightKg: CASE_WEIGHT_KG, ...box(t.w, t.l)})),
  {kind: 'accessory', size: '10 × 10 cm', weightKg: 0.3, widthCm: 15, lengthCm: 15, heightCm: 5},
];
