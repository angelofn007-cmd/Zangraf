import type {PackageRule} from './shipping';

/**
 * Peso e caixa de cada produto para a cotação da Frenet (peso em kg, medidas em cm, já com a embalagem).
 * A primeira regra que combina vale; ponha as mais específicas primeiro.
 *
 * Exemplo (valores ilustrativos, não use):
 *   {kind: 'album', size: '24 × 30 cm', stock: '800 g', weightKg: 0.9, perSheetKg: 0.05, heightCm: 5, perSheetCm: 0.2, widthCm: 30, lengthCm: 37}
 *   {kind: 'case', weightKg: 0.6, heightCm: 8, widthCm: 32, lengthCm: 38}
 *
 * Enquanto um produto do carrinho não tiver regra aqui, o frete daquele pedido fica "a confirmar"
 * com a equipe, como antes.
 * PENDENTE: o dono vai passar os pesos e as caixas reais.
 */
export const SHIPPING_PACKAGES: readonly PackageRule[] = [];
