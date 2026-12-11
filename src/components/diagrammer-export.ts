import {ensureProjectFonts} from '@/lib/album-fonts';
import {drawIcons,drawTexture,surfaceFit,surfaceUrl} from '@/lib/album-decorations';
import {coverPageIndices} from '@/lib/cover-production';
import {ISSUE_INFO,checkAlbum,issueGroups} from '@/lib/album-check';
import { cropRectangle, defaultCover, defaultBackCover, spreadRectangles, projectSpec, frameGeometry, printDimensions, validateProjectForPrint, type LayoutProject, type Slot, loadProject } from '@/lib/layout-projects';
import {drawCoverText,drawAlbumTexts} from './diagrammer-text';
import {applyPhotoAdjust,isNeutralAdjust,photoWarmthLayer} from '@/lib/photo-adjust';
import {rotatedImageBox} from '@/lib/frame-rotation';

function adjustedPhoto(ctx:CanvasRenderingContext2D,bitmap:ImageBitmap,crop:{x:number;y:number;width:number;height:number},width:number,height:number,slot:Slot):HTMLCanvasElement|undefined{
 const t=ctx.getTransform(),scale=Math.hypot(t.a,t.b)||1;
 let w=Math.max(1,Math.round(width*scale)),h=Math.max(1,Math.round(height*scale));
 const limit=Math.sqrt(60000000/(w*h));if(limit<1){w=Math.max(1,Math.floor(w*limit));h=Math.max(1,Math.floor(h*limit));}
 const piece=document.createElement('canvas');piece.width=w;piece.height=h;
 const p=piece.getContext('2d');if(!p)return undefined;
 p.drawImage(bitmap,crop.x,crop.y,crop.width,crop.height,0,0,w,h);
 const pixels=p.getImageData(0,0,w,h);applyPhotoAdjust(pixels.data,slot.adjust);p.putImageData(pixels,0,0);
 const warmth=photoWarmthLayer(slot.adjust);
 if(warmth){p.globalCompositeOperation='soft-light';p.globalAlpha=warmth.opacity;p.fillStyle=warmth.color;p.fillRect(0,0,w,h);}

 return piece;
}
/** O retângulo cai inteiro fora da folha que está sendo desenhada? */
function outsideCanvas(ctx:CanvasRenderingContext2D,x:number,y:number,width:number,height:number){
 const t=ctx.getTransform();const xs:number[]=[],ys:number[]=[];
 for(const [px,py] of [[x,y],[x+width,y],[x,y+height],[x+width,y+height]]){xs.push(t.a*px+t.c*py+t.e);ys.push(t.b*px+t.d*py+t.f);}
 return Math.max(...xs)<=0||Math.min(...xs)>=ctx.canvas.width||Math.max(...ys)<=0||Math.min(...ys)>=ctx.canvas.height;
}
/** Abre a foto original; se o navegador perdeu o arquivo (Safari), lê de novo do armazenamento. */
async function openPhoto(project:LayoutProject,photo:LayoutProject['photos'][number]):Promise<ImageBitmap>{
 try{return await createImageBitmap(photo.blob);}catch(first){
  const stored=(await loadProject(project.id).catch(()=>undefined))?.photos.find(p=>p.id===photo.id);
  if(stored){try{return await createImageBitmap(new Blob([await stored.blob.arrayBuffer()],{type:stored.blob.type||'image/jpeg'}));}catch{/* segue para o erro */}}
  // Nunca troca pela prévia: a impressão sairia em baixa resolução.
  throw new Error(`Não foi possível abrir a foto “${photo.name}”. Recarregue a página e tente de novo; se continuar, envie essa foto outra vez.`,{cause:first});
 }
}
/** `trim`: quadro visível (sem a sangria); `page`: área inteira e sangria. Quadro girado: gira em volta do centro do
 * quadro e mostra só ele — e, rente à borda em 90°/180°/270°, também a sangria desse lado —, igual à tela. */
async function drawPhoto(ctx:CanvasRenderingContext2D,project:LayoutProject,slot:Slot,x:number,y:number,width:number,height:number,trim?:{x:number;y:number;w:number;h:number},page?:{w:number;h:number;bleed:number}){
 const photo=project.photos.find(p=>p.id===slot.photoId);if(!photo)return;
 if(slot.rotation&&trim&&page)({x,y,w:width,h:height}=rotatedImageBox(trim,slot.rotation,page.w,page.h,page.bleed));
 // Página de uma lâmina: a foto que cai toda na outra metade nem precisa ser aberta.
 if(!slot.rotation&&outsideCanvas(ctx,x,y,width,height))return;
 const bitmap=await openPhoto(project,photo);
 try{const crop=cropRectangle(bitmap.width,bitmap.height,width,height,slot);ctx.save();if(slot.rotation){const t=trim||{x,y,w:width,h:height},cx=t.x+t.w/2,cy=t.y+t.h/2;ctx.translate(cx,cy);ctx.rotate(slot.rotation*Math.PI/180);ctx.translate(-cx,-cy);ctx.beginPath();ctx.rect(x,y,width,height);ctx.clip();}ctx.translate(x+(slot.flipX?width:0),y+(slot.flipY?height:0));ctx.scale(slot.flipX?-1:1,slot.flipY?-1:1);const piece=isNeutralAdjust(slot.adjust)?undefined:adjustedPhoto(ctx,bitmap,crop,width,height,slot);if(piece){ctx.drawImage(piece,0,0,width,height);piece.width=1;piece.height=1;}else ctx.drawImage(bitmap,crop.x,crop.y,crop.width,crop.height,0,0,width,height);ctx.restore();}finally{bitmap.close();}
}
const surfaces=new Map<string,Promise<ImageBitmap>>();
/** Carrega a textura fotográfica em resolução de impressão (uma vez por sessão). */
function loadSurface(id:string){
 let task=surfaces.get(id);
 if(!task){
  task=fetch(surfaceUrl(id)).then(response=>{if(!response.ok)throw new Error('Não foi possível carregar a textura de fundo. Confira a conexão e tente de novo.');return response.blob();}).then(blob=>createImageBitmap(blob));
  surfaces.set(id,task);task.catch(()=>surfaces.delete(id));
 }
 return task;
}
/** Desenha a textura cobrindo a área com sangria, centralizada, igual à pré-visualização. */
async function drawSurface(ctx:CanvasRenderingContext2D,id:string|undefined,width:number,height:number,bleed:number){
 if(!id)return;
 const image=await loadSurface(id);const fit=surfaceFit(id,width,height,bleed);
 ctx.drawImage(image,(width-fit.w)/2,(height-fit.h)/2,fit.w,fit.h);
}
async function drawComposition(ctx:CanvasRenderingContext2D,project:LayoutProject,index:number){
 await ensureProjectFonts(project);
 const spec=projectSpec(project,index);
 if(index<0){
  const cover=index===-2?(project.backCover||defaultBackCover()):(project.cover||defaultCover());
  const bleed=spec.bleedMm;
  ctx.fillStyle=cover.color;ctx.fillRect(-bleed,-bleed,spec.widthMm+bleed*2,spec.heightMm+bleed*2);
  await drawSurface(ctx,cover.surface,spec.widthMm,spec.heightMm,bleed);
  if(cover.backgroundPhotoId)await drawPhoto(ctx,project,{photoId:cover.backgroundPhotoId,x:50,y:50,zoom:1},-bleed,-bleed,spec.widthMm+bleed*2,spec.heightMm+bleed*2);
  drawTexture(ctx,cover.texture,spec.widthMm,spec.heightMm,bleed);
  await drawPhoto(ctx,project,cover.photo,-bleed,-bleed,spec.widthMm+bleed*2,spec.heightMm+bleed*2);
  if(cover.photo.photoId&&!cover.customText){ctx.fillStyle='rgba(0,0,0,.16)';ctx.fillRect(-bleed,-bleed,spec.widthMm+bleed*2,spec.heightMm+bleed*2)}
  if(cover.composition){
   const composition=cover.composition;const physical={...spec,widthMm:spec.widthMm/2};
   for(const [i,rect] of spreadRectangles(composition).entries()){const {image,trim}=frameGeometry(rect,physical,false,composition.spacing);await drawPhoto(ctx,project,composition.slots[i],image.x,image.y,image.w,image.h,trim,{w:spec.widthMm,h:spec.heightMm,bleed:spec.bleedMm});}
  }
  drawCoverText(ctx,cover,spec.widthMm,spec.heightMm,index===-2);
  drawAlbumTexts(ctx,cover.texts||[],spec.widthMm,spec.heightMm);
  drawIcons(ctx,cover.icons||[],spec.widthMm,spec.heightMm);
 }else{
  const spread=project.spreads[index];if(!spread)throw new Error('A lâmina solicitada não existe.');
  ctx.fillStyle=spread.background||'#ffffff';ctx.fillRect(-spec.bleedMm,-spec.bleedMm,spec.widthMm*2+spec.bleedMm*2,spec.heightMm+spec.bleedMm*2);
  await drawSurface(ctx,spread.surface,spec.widthMm*2,spec.heightMm,spec.bleedMm);
  if(spread.backgroundPhotoId)await drawPhoto(ctx,project,{photoId:spread.backgroundPhotoId,x:50,y:50,zoom:1},-spec.bleedMm,-spec.bleedMm,spec.widthMm*2+spec.bleedMm*2,spec.heightMm+spec.bleedMm*2);
  if(spread.rightBackground){ctx.fillStyle=spread.rightBackground;ctx.fillRect(spec.widthMm,-spec.bleedMm,spec.widthMm+spec.bleedMm,spec.heightMm+spec.bleedMm*2);}
  drawTexture(ctx,spread.texture,spec.widthMm*2,spec.heightMm,spec.bleedMm);
  for(const [frameIndex,rect] of spreadRectangles(spread).entries()){
   const {image,trim}=frameGeometry(rect,spec,true,spread.spacing);
   await drawPhoto(ctx,project,spread.slots[frameIndex],image.x,image.y,image.w,image.h,trim,{w:spec.widthMm*2,h:spec.heightMm,bleed:spec.bleedMm});
  }
  drawAlbumTexts(ctx,spread.texts||[],spec.widthMm*2,spec.heightMm);
  drawIcons(ctx,spread.icons||[],spec.widthMm*2,spec.heightMm);
 }
}
export async function renderPage(project:LayoutProject,index:number):Promise<HTMLCanvasElement>{
 const spec=projectSpec(project,index);
 const canvas=document.createElement('canvas');canvas.width=index<0?1000:1600;
 const physicalWidth=spec.widthMm*(index<0?1:2),scale=canvas.width/physicalWidth;
 canvas.height=Math.round(spec.heightMm*scale);
 const ctx=canvas.getContext('2d');if(!ctx)throw new Error('Este navegador não permite exportar a prévia.');
 ctx.fillStyle='#ffffff';ctx.fillRect(0,0,canvas.width,canvas.height);
 ctx.save();ctx.scale(scale,scale);await drawComposition(ctx,project,index);ctx.restore();
 return canvas;
}
export type PrintFileKind = 'cover-front' | 'cover-back' | 'page' | 'spread';

/** Canvas JPEGs are frequently tagged as 96 DPI. Set an explicit JFIF density. */
export async function jpegWithDpi(blob:Blob,dpi:number):Promise<Blob>{
 const bytes=new Uint8Array(await blob.arrayBuffer());
 if(bytes[0]!==255||bytes[1]!==216)throw new Error('O navegador não gerou um JPG válido.');
 let offset=2;
 while(offset+17<bytes.length&&bytes[offset]===255){
  const marker=bytes[offset+1];if(marker===218||marker===217)break;
  const length=bytes[offset+2]*256+bytes[offset+3];
  if(marker===224&&String.fromCharCode(...bytes.slice(offset+4,offset+9))==='JFIF\0'){
   bytes[offset+11]=1;bytes[offset+12]=dpi>>8;bytes[offset+13]=dpi&255;bytes[offset+14]=dpi>>8;bytes[offset+15]=dpi&255;
   return new Blob([bytes],{type:'image/jpeg'});
  }
  if(length<2)break;offset+=2+length;
 }
 const jfif=new Uint8Array([255,224,0,16,74,70,73,70,0,1,1,1,dpi>>8,dpi&255,dpi>>8,dpi&255,0,0]);
 return new Blob([bytes.slice(0,2),jfif,bytes.slice(2)],{type:'image/jpeg'});
}

async function canvasJpeg(canvas:HTMLCanvasElement,dpi:number){
 const blob=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(value=>value?resolve(value):reject(new Error('Não foi possível gerar a imagem JPG.')),'image/jpeg',.97));
 return jpegWithDpi(blob,dpi);
}

/** Individual file renderer, also used by order upload. index is zero based. */
export async function renderPrintJpeg(project:LayoutProject,kind:PrintFileKind,index=0):Promise<Blob>{
 validateProjectForPrint(project);
 const spec=projectSpec(project,kind==='cover-front'?-1:kind==='cover-back'?-2:0);
 const isCover=kind==='cover-front'||kind==='cover-back';
 if(isCover&&!coverPageIndices(project.productionModel?.coverMode).includes(kind==='cover-back'?-2:-1))throw new Error('Este produto não possui essa parte de capa personalizável.');
 if(!Number.isInteger(index)||index<0)throw new Error('Página inválida.');
 const dimensions=printDimensions(spec,kind==='spread');
 if(dimensions.width*dimensions.height>100000000)throw new Error('Este formato excede o limite de exportação deste navegador.');
 const canvas=document.createElement('canvas');canvas.width=dimensions.width;canvas.height=dimensions.height;
 const ctx=canvas.getContext('2d');if(!ctx)throw new Error('Não foi possível preparar o arquivo de produção.');
 const scale=spec.dpi/25.4;
 ctx.fillStyle='#ffffff';ctx.fillRect(0,0,canvas.width,canvas.height);
 ctx.save();ctx.scale(scale,scale);
 ctx.translate(spec.bleedMm-(kind==='page'&&index%2?spec.widthMm:0),spec.bleedMm);
 await drawComposition(ctx,project,isCover?(kind==='cover-back'?-2:-1):kind==='page'?Math.floor(index/2):index);
 ctx.restore();
 const blob=await canvasJpeg(canvas,spec.dpi);canvas.width=1;canvas.height=1;return blob;
}

/** Avisos importantes que o cliente confirma no pagamento (os mesmos da revisão; qualidade só abaixo de 150 DPI). */
export function printWarnings(project:LayoutProject):string[]{
 if(!project.printSpec)return ['O tamanho do álbum ainda não foi escolhido.'];
 return issueGroups(checkAlbum(project)).filter(group=>group.kind!=='limit-dpi'&&group.kind!=='duplicate').map(group=>`${ISSUE_INFO[group.kind].title}. ${ISSUE_INFO[group.kind].hint}`);
}

/**
 * Este aparelho consegue montar os arquivos de impressão do projeto? O Safari do iPhone/iPad recusa telas de desenho
 * acima de ~16,7 milhões de pixels (álbuns grandes a 300 dpi passam disso). Testa cada tamanho necessário antes de
 * criar o pedido, para avisar logo no começo em vez de falhar no meio do envio.
 */
export function printFitsThisDevice(project:LayoutProject):boolean{
 const sizes=new Set<string>();
 const inside=project.productionModel?.insideMode==='spread';
 try{
  const page=printDimensions(projectSpec(project,0),inside);sizes.add(page.width+'x'+page.height);
  for(const index of coverPageIndices(project.productionModel?.coverMode)){const cover=printDimensions(projectSpec(project,index),false);sizes.add(cover.width+'x'+cover.height);}
 }catch{return true;/* formato inválido: a validação do envio mostra a mensagem certa */}
 for(const size of sizes){
  const [width,height]=size.split('x').map(Number);
  const canvas=document.createElement('canvas');
  try{
   canvas.width=width;canvas.height=height;
   const ctx=canvas.getContext('2d');if(!ctx)return false;
   ctx.fillStyle='#000';ctx.fillRect(width-1,height-1,1,1);
   if(ctx.getImageData(width-1,height-1,1,1).data[3]!==255)return false;
  }catch{return false;}
  finally{canvas.width=1;canvas.height=1;}
 }
 return true;
}
