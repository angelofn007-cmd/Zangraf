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
export type FrameAnchor={x?:'left'|'center'|'right';y?:'top'|'center'|'bottom'};
export function fitFrameToPhoto(rect:FrameRect,photoAspect:number,spec:PrintSpec,gutter:boolean,spacing?:LayoutSpacing,anchor:FrameAnchor={}):FrameRect{
 if(!(photoAspect>0)||!Number.isFinite(photoAspect))return rect;
 const current=frameImageAspect(rect,spec,gutter,spacing);
 if(Math.abs(current/photoAspect-1)<.002)return rect;
 // Quadro largo demais encolhe a largura; alto demais, a altura.
 const shrinkWidth=current>photoAspect;
 const build=(t:number):FrameRect=>shrinkWidth
  ?{x:rect.x+rect.w*(1-t)*(anchor.x==='left'?0:anchor.x==='right'?1:.5),y:rect.y,w:rect.w*t,h:rect.h}
  :{x:rect.x,y:rect.y+rect.h*(1-t)*(anchor.y==='top'?0:anchor.y==='bottom'?1:.5),w:rect.w,h:rect.h*t};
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

/** Duas fotos lado a lado, cada uma ocupando a altura toda da sua metade (ex.: uma por página). */
export function isSideBySidePair(frames:FrameRect[]){
 if(frames.length!==2)return false;
 const [a,b]=[...frames].sort((p,q)=>p.x-q.x);
 const near=(p:number,q:number)=>Math.abs(p-q)<.002;
 return near(a.x,0)&&near(a.x+a.w,b.x)&&near(b.x+b.w,1)&&[a,b].every(f=>near(f.y,0)&&near(f.h,1));
}

/**
 * Mostra a foto `index` inteira no quadro dela. Na lâmina com duas fotos lado a lado, as fotos ficam encostadas
 * (sem espaço entre elas): a que não cobre a página inteira fica apoiada embaixo (sobra só em cima) ou
 * encostada na outra, do lado da dobra. Nos outros layouts, o quadro encolhe centralizado.
 */
export function fitPhotoInSpread(frames:FrameRect[],index:number,photoAspect:number,spec:PrintSpec,gutter:boolean,spacing?:LayoutSpacing):{frames:FrameRect[];spacing?:LayoutSpacing}{
 if(!isSideBySidePair(frames)){
  return {frames:frames.map((rect,i)=>i===index?fitFrameToPhoto(rect,photoAspect,spec,gutter,spacing):rect),spacing};
 }
 // Sem espaço entre as duas; a margem externa continua a mesma (sem respiro definido: sangria total, como antes).
 const snug:LayoutSpacing={marginMm:spacing?.marginMm??0,gapMm:0};
 const rect=frames[index],onRight=rect.x>=.5-.002;
 return {frames:frames.map((r,i)=>i===index?fitFrameToPhoto(rect,photoAspect,spec,gutter,snug,{x:onRight?'left':'right',y:'bottom'}):r),spacing:snug};
}
