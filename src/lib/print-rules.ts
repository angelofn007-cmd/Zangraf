export const MAX_ALBUM_SHEETS = 60;
/**
 * `single`: produto de uma foto só (bolacha, quadro…). A medida fica guardada pela metade da largura,
 * porque o diagramador trata a área como uma lâmina aberta (2 × largura) — assim a mesma montagem,
 * prévia e exportação servem, sem dobra no meio. O valor diz o formato do corte: quadrado ou redondo.
 */
export type SinglePhotoShape = 'square' | 'round';
export type PhysicalPrintSpec = {widthMm:number;heightMm:number;bleedMm:number;dpi:number;single?:SinglePhotoShape};
export function configuredSheetCount(value:string){
 const match=/^(\d+)\s*l[âa]minas?$/i.exec(value.trim());
 const count=match?Number(match[1]):0;
 if(!Number.isInteger(count)||count<1||count>MAX_ALBUM_SHEETS)throw new Error(`Escolha uma quantidade entre 1 e ${MAX_ALBUM_SHEETS} lâminas.`);
 return count;
}
/** Medida inteira de um produto de foto única (como o SAX descreve): de 2 a 100 cm, sangria de 0 a 5 mm, 300 DPI. */
export function validateSinglePhotoSize<T extends {widthMm:number;heightMm:number;bleedMm:number;dpi:number}>(size:T):T{
 if(![size.widthMm,size.heightMm].every(value=>Number.isFinite(value)&&value>=20&&value<=1000)||!Number.isFinite(size.bleedMm)||size.bleedMm<0||size.bleedMm>5||size.dpi!==300)throw new Error('Use medidas entre 2 e 100 cm, sangria de 0 a 5 mm e resolução de 300 DPI.');
 return size;
}
export function validatePhysicalPrintSpec<T extends PhysicalPrintSpec>(spec:T):T{
 if(spec.single!==undefined){
  if(spec.single!=='square'&&spec.single!=='round')throw new Error('Formato de foto inválido.');
  validateSinglePhotoSize({...spec,widthMm:spec.widthMm*2});
  return spec;
 }
 if(![spec.widthMm,spec.heightMm].every(value=>Number.isFinite(value)&&value>=100&&value<=1000)||![0,3].includes(spec.bleedMm)||spec.dpi!==300)throw new Error('Use medidas entre 10 e 100 cm e resolução de 300 DPI. Capas podem usar o tamanho total do arquivo; o miolo usa 0,3 cm de sangria por lado.');
 return spec;
}
export function physicalPrintDimensions(spec:PhysicalPrintSpec,spread=false){
 validatePhysicalPrintSpec(spec);
 return {width:Math.round(((spread?spec.widthMm*2:spec.widthMm)+spec.bleedMm*2)/25.4*spec.dpi),height:Math.round((spec.heightMm+spec.bleedMm*2)/25.4*spec.dpi)};
}
