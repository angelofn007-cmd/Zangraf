import {coverSpineMm} from './album-layouts';
import {BACKGROUND_FACE} from './photo-focus';
import {coverPageIndices} from './cover-production';
import {cropRectangle,effectiveDpi,frameGeometry,projectSpec,resolutionLevel,spreadRectangles,type AlbumText,type LayoutProject,type Photo,type Slot} from './layout-projects';

/** Distância mínima entre o texto e a borda de corte (a mesma da guia de área segura). */
export const SAFE_MARGIN_MM=5;
/** Faixa em volta do dorso da capa em que um rosto fica "dentro" da dobra. */
export const FOLD_BAND_MM=12;
/** Anti-Risco: 1,5 cm de debruagem de cada lado do dorso (a faixa clara do editor). */
export const HINGE_MM=15;
/** O rosto avisa quando entra mais que isto na margem, ou quando esta parte dele cai na dobra da capa. */
const FACE_MARGIN_MM=2,FACE_FOLD_PART=.15;
/** Parte do rosto que precisa aparecer no quadro para ele contar. */
const FACE_VISIBLE_PART=.35;

export type IssueKind='blank-cover'|'empty-spread'|'empty-frame'|'low-dpi'|'face-margin'|'text-edge'|'duplicate'|'limit-dpi';
export type AlbumIssue={kind:IssueKind;level:'error'|'warning';page:number;frame?:number;textId?:string;dpi?:number;detail:string};
export type IssueGroup={kind:IssueKind;level:'error'|'warning';issues:AlbumIssue[]};

type Box={x:number;y:number;w:number;h:number};
/** Um aviso por tipo de problema: título e o porquê. */
export const ISSUE_INFO:Record<IssueKind,{title:string;hint:string}>={
 'blank-cover':{title:'Sua capa está em branco',hint:'Ela será impressa assim. Coloque uma foto, um fundo ou um texto.'},
 'empty-spread':{title:'Há lâminas em branco',hint:'Sem foto nem texto, elas saem vazias na impressão.'},
 'empty-frame':{title:'Há quadros sem foto',hint:'Esses espaços ficarão vazios. Coloque uma foto ou apague o quadro.'},
 'low-dpi':{title:'Foto com qualidade muito baixa',hint:'Ela vai sair borrada ou quadriculada. Diminua o zoom, use um quadro menor ou envie a foto original (as do WhatsApp perdem qualidade).'},
 'face-margin':{title:'Rosto muito perto da margem',hint:'Na margem escura ou na faixa clara da dobra, o rosto pode ser cortado ou dobrado. Arraste a foto para dentro.'},
 'text-edge':{title:'Texto muito perto da borda',hint:'Ele pode ser cortado no acabamento. Afaste o texto da beirada.'},
 'duplicate':{title:'Há fotos repetidas',hint:'A mesma foto aparece mais de uma vez. Confira se foi de propósito.'},
 'limit-dpi':{title:'Foto um pouco menos nítida',hint:'Dá para imprimir, mas ela perde um pouco de nitidez neste tamanho.'},
};
export const ISSUE_ORDER:IssueKind[]=['low-dpi','blank-cover','empty-spread','empty-frame','face-margin','text-edge','duplicate','limit-dpi'];
/** Junta os problemas por tipo, do mais importante para o menos. */
export function issueGroups(issues:AlbumIssue[]):IssueGroup[]{
 return ISSUE_ORDER.flatMap(kind=>{const list=issues.filter(issue=>issue.kind===kind);return list.length?[{kind,level:list[0].level,issues:list}]:[];});
}

/** Rostos de uma foto (0–1), quando conhecidos: centro e, se houver, a caixa e o tamanho. */
export type FaceLookup=(photoId:string)=>{x:number;y:number;size?:number;box?:{x:number;y:number;w:number;h:number}}[]|undefined;

export function pageLabel(project:LayoutProject,page:number){
 if(page>=0)return project.printSpec?.single!==undefined?'Sua foto':`Lâmina ${page+1}`;
 if(page===-1)return project.productionModel?.coverMode==='wrap'?'Capa':'Capa (frente)';
 return 'Capa (verso)';
}

/**
 * Capa da frente personalizável sem nada: nem foto, fundo, texto ou ícone. Pode ser de propósito, então é só um aviso.
 * Quadros vazios na capa já são apontados um a um.
 */
export function isCoverBlank(project:LayoutProject){
 if(!coverPageIndices(project.productionModel?.coverMode).includes(-1))return false;
 const cover=project.cover;
 if(!cover)return true;
 const part=cover.composition;
 if(cover.photo.photoId||part?.slots.length)return false;
 const white=(color?:string)=>!color||/^#f{3}(f{3})?$/i.test(color);
 if(!white(cover.color)||!white(part?.background)||!white(part?.rightBackground))return false;
 for(const layer of [cover,part])if(layer&&(layer.backgroundPhotoId||layer.surface||(layer.texture&&layer.texture!=='none')||layer.icons?.length||layer.texts?.some(t=>t.text.trim())))return false;
 return !!cover.customText||!(cover.title.trim()||cover.subtitle.trim());
}

/** Caixa aproximada ocupada pelo texto, em mm. Estima a quebra de linha pelo tamanho médio das letras. */
export function textBox(text:AlbumText,widthMm:number,heightMm:number){
 const font=text.fontSize*25.4/72,line=font*1.25,char=font*.52;
 const boxWidth=widthMm*text.width/100;
 const perLine=Math.max(1,Math.floor(boxWidth/char));
 const paragraphs=text.text.split('\n');
 const lines=paragraphs.reduce((sum,p)=>sum+Math.max(1,Math.ceil(p.length/perLine)),0);
 const used=Math.min(boxWidth,Math.max(...paragraphs.map(p=>p.length))*char);
 const boxLeft=widthMm*text.x/100,top=heightMm*text.y/100+(text.rotation===90?0:Math.max(0,heightMm*(text.height||0)/100-lines*line)/2);
 const left=text.align==='center'?boxLeft+(boxWidth-used)/2:text.align==='right'?boxLeft+boxWidth-used:boxLeft;
 return {left,right:left+used,top,bottom:top+lines*line};
}

/**
 * Tudo que pode dar problema na impressão, com a lâmina (e o quadro ou texto) onde está.
 * `faces` é opcional: sem ele, não dá para saber se há rosto nas margens ou na dobra da capa.
 */
export function checkAlbum(project:LayoutProject,faces?:FaceLookup):AlbumIssue[]{
 const issues:AlbumIssue[]=[];
 const photos=new Map<string,Photo>(project.photos.map(p=>[p.id,p]));
 const uses=new Map<string,{page:number;frame:number}[]>();
 const usePhoto=(slot:Slot|undefined,page:number,frame:number)=>{if(slot?.photoId)uses.set(slot.photoId,[...(uses.get(slot.photoId)||[]),{page,frame}]);};
 const checkResolution=(slot:Slot,page:number,frame:number,w:number,h:number,target:number)=>{
  const photo=photos.get(slot.photoId||'');if(!photo)return;
  const dpi=effectiveDpi(photo,w,h,slot);const level=resolutionLevel(dpi,target);
  if(level!=='ok'&&dpi!==undefined)issues.push({kind:level==='low'?'low-dpi':'limit-dpi',level:level==='low'?'error':'warning',page,frame,dpi,detail:`${photo.name} · ${Math.round(dpi)} DPI de ${target}`});
 };

 // Rosto nas bordas que o corte leva (margem escura) ou na dobra da capa (faixa clara). A dobra do meio das lâminas não avisa.
 const checkFaces=(slot:Slot,page:number,frame:number,trim:Box,image:Box,safe:Box,fold?:{x:number;band:number})=>{
  const photo=photos.get(slot.photoId||'');const known=faces?.(slot.photoId||'');
  if(!photo?.width||!photo.height||!known?.length)return;
  const crop=cropRectangle(photo.width,photo.height,image.w,image.h,slot);
  const largest=Math.max(...known.map(face=>face.size??0));
  for(const face of known){
   // Gente bem menor, ao fundo, não conta.
   if(face.size!==undefined&&face.size<largest*BACKGROUND_FACE)continue;
   const box=face.box??{x:face.x-.0005,y:face.y-.0005,w:.001,h:.001};
   let u=(box.x*photo.width-crop.x)/crop.width,v=(box.y*photo.height-crop.y)/crop.height;
   const du=box.w*photo.width/crop.width,dv=box.h*photo.height/crop.height;
   if(slot.flipX)u=1-u-du;
   if(slot.flipY)v=1-v-dv;
   const left=image.x+u*image.w,top=image.y+v*image.h,width=du*image.w,height=dv*image.h;
   // Só interessa o pedaço do rosto que aparece no quadro.
   const x1=Math.max(left,trim.x),x2=Math.min(left+width,trim.x+trim.w),y1=Math.max(top,trim.y),y2=Math.min(top+height,trim.y+trim.h);
   if(x2<=x1||y2<=y1)continue;
   const area=(x2-x1)*(y2-y1);
   // Rosto quase todo fora do quadro não é um rosto da página: sobrou só uma pontinha.
   if(area<width*height*FACE_VISIBLE_PART)continue;
   // Quanto o rosto passa da área segura em cada lado onde a foto chega até a margem (cortado pela beirada também conta).
   const right=safe.x+safe.w,bottom=safe.y+safe.h;
   const deep=Math.max(trim.x<safe.x?safe.x-left:0,trim.x+trim.w>right?left+width-right:0,trim.y<safe.y?safe.y-top:0,trim.y+trim.h>bottom?top+height-bottom:0);
   const folded=fold?Math.min(x2,fold.x+fold.band/2)-Math.max(x1,fold.x-fold.band/2):0;
   if(deep<=Math.min(FACE_MARGIN_MM,(x2-x1)/2)&&folded<=(x2-x1)*FACE_FOLD_PART)continue;
   issues.push({kind:'face-margin',level:'error',page,frame,detail:photo.name});return;
  }
 };

 project.spreads.forEach((spread,page)=>{
  const spec=projectSpec(project,page);const W=spec.widthMm*2,H=spec.heightMm;
  const safe={x:SAFE_MARGIN_MM,y:SAFE_MARGIN_MM,w:W-SAFE_MARGIN_MM*2,h:H-SAFE_MARGIN_MM*2};
  const filled=spread.slots.some(slot=>slot?.photoId&&photos.has(slot.photoId));
  // Lâmina sem nada: um aviso só, em vez de um por quadro.
  if(!filled&&!spread.backgroundPhotoId&&!spread.texts?.some(t=>t.text.trim())&&!spread.icons?.length){
   issues.push({kind:'empty-spread',level:'error',page,detail:'Sem fotos nem textos'});return;
  }
  spreadRectangles(spread).forEach((rect,frame)=>{
   const slot=spread.slots[frame];
   if(!slot?.photoId||!photos.has(slot.photoId)){issues.push({kind:'empty-frame',level:'error',page,frame,detail:`Quadro ${frame+1}`});return;}
   usePhoto(slot,page,frame);
   const {trim,image}=frameGeometry(rect,spec,true,spread.spacing);
   checkResolution(slot,page,frame,image.w,image.h,spec.dpi);
   checkFaces(slot,page,frame,trim,image,safe);
  });
  for(const text of spread.texts||[]){
   if(!text.text.trim()||text.rotation===90)continue;
   const box=textBox(text,W,H);const short=text.text.trim().slice(0,30)+(text.text.trim().length>30?'…':'');
   if(box.left<SAFE_MARGIN_MM||box.top<SAFE_MARGIN_MM||box.right>W-SAFE_MARGIN_MM||box.bottom>H-SAFE_MARGIN_MM)
    issues.push({kind:'text-edge',level:'error',page,textId:text.id,detail:`“${short}”`});
  }
 });

 if(isCoverBlank(project))issues.push({kind:'blank-cover',level:'warning',page:-1,detail:'Sem foto, fundo ou texto'});
 // Capas: resolução, quadros vazios e repetições.
 const covers=coverPageIndices(project.productionModel?.coverMode);
 for(const [cover,page] of [[project.cover,-1],[project.backCover,-2]] as const){
  if(!cover||!covers.includes(page))continue;
  const spec=projectSpec(project,page);
  // Só a capa inteira tem dobra no meio: o dorso (mais um pouco de cada lado).
  const wrap=project.productionModel?.coverMode==='wrap'&&page===-1;
  const hinge=/anti-?risco/i.test(project.productionModel?.name||'');
  const fold=wrap?{x:spec.widthMm/2,band:coverSpineMm(project)+(hinge?HINGE_MM*2:FOLD_BAND_MM)}:undefined;
  const margins=project.productionModel?.coverMargins;
  const edge=(mm=0)=>Math.max(SAFE_MARGIN_MM,mm-spec.bleedMm);
  const safe={x:edge(margins?.leftMm),y:edge(margins?.topMm),w:spec.widthMm-edge(margins?.leftMm)-edge(margins?.rightMm),h:spec.heightMm-edge(margins?.topMm)-edge(margins?.bottomMm)};
  if(cover.composition){
   spreadRectangles(cover.composition).forEach((rect,frame)=>{
    const slot=cover.composition!.slots[frame];
    const spine=Math.abs(rect.x+rect.w/2-.5)<.001&&rect.w<.15;
    if(!slot?.photoId||!photos.has(slot.photoId)){if(!spine)issues.push({kind:'empty-frame',level:'error',page,frame,detail:`Quadro ${frame+1}`});return;}
    usePhoto(slot,page,frame);
    const {trim,image}=frameGeometry(rect,{...spec,widthMm:spec.widthMm/2},false,cover.composition!.spacing);
    checkResolution(slot,page,frame,image.w,image.h,spec.dpi);
    if(!spine)checkFaces(slot,page,frame,trim,image,safe,fold);
   });
  }else if(cover.photo.photoId&&photos.has(cover.photo.photoId)){
   usePhoto(cover.photo,page,0);
   const image={x:-spec.bleedMm,y:-spec.bleedMm,w:spec.widthMm+spec.bleedMm*2,h:spec.heightMm+spec.bleedMm*2};
   checkResolution(cover.photo,page,0,image.w,image.h,spec.dpi);
   checkFaces(cover.photo,page,0,{x:0,y:0,w:spec.widthMm,h:spec.heightMm},image,safe,fold);
  }
 }

 // A mesma foto em mais de um lugar, ou o mesmo arquivo importado duas vezes.
 const sameFile=new Map<string,string>();
 for(const id of uses.keys()){
  const p=photos.get(id)!;const key=`${p.name}|${p.blob?.size}|${p.width}x${p.height}`;
  const first=sameFile.get(key);
  if(first)uses.set(first,[...uses.get(first)!,...uses.get(id)!]),uses.delete(id);else sameFile.set(key,id);
 }
 for(const [id,places] of uses){
  if(places.length<2)continue;
  const sorted=[...places].sort((a,b)=>(a.page<0?1e6-a.page:a.page)-(b.page<0?1e6-b.page:b.page));
  for(const place of sorted.slice(1))
   issues.push({kind:'duplicate',level:'warning',page:place.page,frame:place.frame,detail:`${photos.get(id)?.name||'Foto'} · também em ${pageLabel(project,sorted[0].page)}`});
 }
 return issues;
}
