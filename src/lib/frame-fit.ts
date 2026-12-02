import {frameGeometry,type FrameRect,type LayoutSpacing,type PrintSpec} from './layout-projects';

/** Proporção da área visível da foto (largura ÷ altura) de um quadro, já com margens, espaços e sangria. */
export function frameImageAspect(rect:FrameRect,spec:PrintSpec,gutter:boolean,spacing?:LayoutSpacing){
 const image=frameGeometry(rect,spec,gutter,spacing).image;
 return image.w/image.h;
}

/**
 * Encolhe o quadro dentro do próprio retângulo, centralizado, até a área visível ter a proporção da foto
 * (mesma conta do "contain": nada é cortado). Nunca cresce além do retângulo original.
 */
export function fitFrameToPhoto(rect:FrameRect,photoAspect:number,spec:PrintSpec,gutter:boolean,spacing?:LayoutSpacing):FrameRect{
 if(!(photoAspect>0)||!Number.isFinite(photoAspect))return rect;
 const current=frameImageAspect(rect,spec,gutter,spacing);
 if(Math.abs(current/photoAspect-1)<.002)return rect;
 // Quadro largo demais encolhe a largura; alto demais, a altura.
 const shrinkWidth=current>photoAspect;
 const build=(t:number):FrameRect=>shrinkWidth
  ?{x:rect.x+rect.w*(1-t)/2,y:rect.y,w:rect.w*t,h:rect.h}
  :{x:rect.x,y:rect.y+rect.h*(1-t)/2,w:rect.w,h:rect.h*t};
 const error=(t:number)=>Math.abs(frameImageAspect(build(t),spec,gutter,spacing)/photoAspect-1);
 let low=.02,high=1,best=1,bestError=error(1);
 for(let i=0;i<48;i++){
  const mid=(low+high)/2,e=error(mid);
  if(e<bestError){best=mid;bestError=e;}
  const aspect=frameImageAspect(build(mid),spec,gutter,spacing);
  // A proporção cresce com a largura e diminui com a altura.
  if((aspect>photoAspect)===shrinkWidth)high=mid;else low=mid;
 }
 return build(best);
}
