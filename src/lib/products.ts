import type {AlbumPriceRule} from './pricing';
import realCatalog from './catalogo-real.json';
export type PrintSize = {label: string; widthMm: number; heightMm: number; bleedMm: number; dpi: number};
export const defaultPrintSizes: PrintSize[] = [[20,20],[24,24],[24,30],[24,34],[22,30],[20,30],[30,20],[30,22],[30,24],[30,30],[30,40],[34,24]].map(([w,h]) => ({label: `${w} × ${h} cm`, widthMm:w*10, heightMm:h*10, bleedMm:3, dpi:300}));
export type ProductKind = 'album' | 'accessory' | 'case' | 'kit';
export type Product = { id: string; name: string; category: string; color: string; description: string; kind?: ProductKind; priceCents?: number; albumPricing?:AlbumPriceRule[]; imageUrl?: string; imageUrls?: string[]; isDemo?: boolean; /** Estojo ou acessório feito com fotos, nomes ou arte do cliente. */ personalizable?: boolean;
 /** Acessório ou estojo de uma foto só (bolacha, quadro…): abre no diagramador sem lâminas e sem capa, no tamanho de printSizes. */ singlePhoto?: boolean;
 /** Corte da foto única: redondo mostra a guia circular no diagramador (o arquivo continua quadrado). */ photoShape?: 'square' | 'round';
 /** Página inicial: posição no carrossel (leque) do topo — 1 esquerda, 2 meio, 3 direita — e a foto mostrada nele. */ homeFan?: 1 | 2 | 3; homeFanImage?: string;
 /** Página inicial: posição na lista de destaques ("Encontre o seu próximo álbum"), de 1 a 12. */ homeFeatured?: number;
 printSizes?: PrintSize[]; options: { sizes: string[]; sheets: string[]; covers: string[]; finishes: string[] } };
export function usesAlbumLayout(product:Pick<Product,'kind'>){return !product.kind || product.kind==='album' || product.kind==='kit';}
/** Feito com fotos ou escolhas próprias do cliente? Álbuns e kits sempre; os outros conforme o admin marcar. */
/** Produto de uma foto só, montado no diagramador (sem lâminas e sem capa). */
export function usesSinglePhoto(product:Pick<Product,'kind'|'singlePhoto'>){return !usesAlbumLayout(product)&&product.singlePhoto===true;}
/** Abre no diagramador: álbuns, kits e produtos de foto única. */
export function usesDiagrammer(product:Pick<Product,'kind'|'singlePhoto'>){return usesAlbumLayout(product)||usesSinglePhoto(product);}
export function isPersonalizable(product:Pick<Product,'kind'|'personalizable'|'singlePhoto'>){return usesAlbumLayout(product)||product.personalizable===true||product.singlePhoto===true;}
/** Nome para os cartões da loja: "Álbum 24 × 30 cm · Acrílico" vira "Álbum 24 × 30 cm", pois o tipo já aparece em pequeno acima. */
export function shortProductName(product:Pick<Product,'name'|'category'|'kind'>){const at=product.name.lastIndexOf(' · ');return (!product.kind||product.kind==='album')&&at>0?product.name.slice(0,at):product.name;}
export function canonicalProductId(id:string){return /^album-(22x30|24x34|30x30|34x24)-acrilico-sobreposto$/.test(id)?id.replace(/-sobreposto$/,''):id;}
export const displayProductText = (value:string) => value.replace(/anti[ -]?r{1,2}isco/gi,'Anti-Risco').replace(/Acrílico transparente/gi,'Acrílico');
export function normalizeProduct(product:Product):Product {return {...product,name:displayProductText(product.name),category:displayProductText(product.category),description:displayProductText(product.description),options:{...product.options,covers:product.options.covers.map(displayProductText)}};}
export const products = (realCatalog as Product[]).map(normalizeProduct);
export type Configuration = { size: string; sheets: string; cover: string; finish: string; stock?: string };
