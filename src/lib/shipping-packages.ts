import type {PackageRule} from './shipping';

/**
 * Peso e caixa de cada produto para a cotação da Frenet (peso em kg, medidas em cm, já com a embalagem).
 * A primeira regra que combina vale; ponha as mais específicas primeiro.
 *
 * Regra da Zangraf (2026-12-08): o frete usa sempre o peso MÁXIMO de cada tamanho, como se fossem
 * 60 lâminas de 800 g, qualquer que seja a quantidade escolhida, já com o estojo:
 *   - todos os álbuns: até 7 kg;
 *   - álbuns de vidro 30 × 30 e 30 × 40: até 17 kg.
 * O estojo comprado junto com um álbum do mesmo tamanho vai na mesma caixa (veja buildQuoteBody).
 *
 * ESTIMATIVA, a confirmar com a equipe: medidas das caixas (álbum + 10 cm em cada lado e 15 cm de
 * altura; 20 cm no vidro), o estojo comprado sozinho (usa o mesmo máximo do álbum) e a bolacha.
 */
const album = (size: string, widthCm: number, lengthCm: number): PackageRule =>
  ({kind: 'album', size, weightKg: 7, widthCm, lengthCm, heightCm: 15});
const estojo = (size: string, widthCm: number, lengthCm: number): PackageRule =>
  ({kind: 'case', size, weightKg: 7, widthCm, lengthCm, heightCm: 15});

export const SHIPPING_PACKAGES: readonly PackageRule[] = [
  {productId: 'album-30x30-vidro', weightKg: 17, widthCm: 40, lengthCm: 40, heightCm: 20},
  {productId: 'album-30x40-vidro', weightKg: 17, widthCm: 40, lengthCm: 50, heightCm: 20},
  album('22 × 30 cm', 32, 40),
  album('30 × 22 cm', 32, 40),
  album('24 × 24 cm', 34, 34),
  album('24 × 30 cm', 34, 40),
  album('24 × 34 cm', 34, 44),
  album('34 × 24 cm', 34, 44),
  album('30 × 30 cm', 40, 40),
  album('30 × 40 cm', 40, 50),
  estojo('24 × 24 cm', 34, 34),
  estojo('30 × 30 cm', 40, 40),
  estojo('34 × 24 cm', 34, 44),
  {kind: 'accessory', size: '10 × 10 cm', weightKg: 0.3, widthCm: 15, lengthCm: 15, heightCm: 5},
];
