/**
 * Detecção de rostos que funciona em qualquer navegador: MediaPipe Face Detector (BlazeFace),
 * servido pelo próprio site em /vendor/mediapipe e carregado só quando é preciso.
 * Se ele não carregar, usa o FaceDetector nativo do navegador (quando existe).
 */
export type FaceBox={x:number;y:number;w:number;h:number};
/** Rosto encontrado: centro e caixa (0–1 da foto) e área relativa à foto. */
export type DetectedFace={x:number;y:number;size:number;box:FaceBox};

const BASE='/vendor/mediapipe';
type Detection={categories?:{score:number}[];boundingBox?:{originX:number;originY:number;width:number;height:number}};
type MediaPipeDetector={detect(image:HTMLCanvasElement):{detections:Detection[]}};
/** Dois modelos: "short range" acerta melhor rostos grandes (retratos); "full range" acha rostos pequenos (de longe, grupos). */
type Detectors={near:MediaPipeDetector;far:MediaPipeDetector|null};
let loading:Promise<Detectors|null>|null=null;

const FAILED_KEY='zg-mediapipe-failed';
/**
 * Carrega o MediaPipe uma vez. Se falhar (rede, navegador sem WebAssembly…), a falha fica lembrada
 * durante a sessão: não baixa de novo os ~14 MB a cada foto; segue com o detector nativo ou sem rostos.
 */
function mediaPipe():Promise<Detectors|null>{
 loading??=(async()=>{
  try{if(sessionStorage.getItem(FAILED_KEY))return null;}catch{/* sem armazenamento: tenta normalmente */}
  try{
   const url=`${BASE}/vision_bundle.sem-envio.mjs`;
   const vision=await import(/* webpackIgnore: true */ url);
   const files=await vision.FilesetResolver.forVisionTasks(`${BASE}/wasm`);
   const create=(model:string)=>vision.FaceDetector.createFromOptions(files,{
    baseOptions:{modelAssetPath:`${BASE}/${model}.tflite`,delegate:'CPU'},
    runningMode:'IMAGE',minDetectionConfidence:.5,
   }) as Promise<MediaPipeDetector>;
   const near=await create('blaze_face_short_range');
   const far=await create('blaze_face_full_range').catch(()=>null);
   return {near,far};
  }catch{
   try{sessionStorage.setItem(FAILED_KEY,'1');}catch{/* lembra só nesta página */}
   return null;
  }
 })();
 return loading;
}

/** Junta rostos repetidos (achados na foto inteira e num pedaço dela). */
export function overlap(a:FaceBox,b:FaceBox){
 const w=Math.max(0,Math.min(a.x+a.w,b.x+b.w)-Math.max(a.x,b.x)),h=Math.max(0,Math.min(a.y+a.h,b.y+b.h)-Math.max(a.y,b.y));
 return w*h/Math.min(a.w*a.h,b.w*b.h);
}

/** Deixa a tela responder entre as passadas do modelo. */
const breathe=()=>new Promise<void>(resolve=>setTimeout(resolve));
export type Found={box:FaceBox;score:number;near:boolean};
/** Acrescenta um rosto à lista, ou funde com o mesmo rosto já achado: fica a caixa do modelo de perto (mais justa), senão a de maior confiança. */
export function mergeFace(found:Found[],box:FaceBox,score:number,near:boolean){
 const same=found.find(item=>overlap(item.box,box)>.4);
 if(!same)found.push({box,score,near});
 else if((near&&!same.near)||(near===same.near&&score>same.score)){same.box=box;same.score=Math.max(score,same.score);same.near=near;}
}

/** Máximo de pedaços olhados por foto (cada um é uma passada do modelo, na thread principal). */
export const MAX_TILES=6;
/** Segunda procura, em pedaços menores, só em fotos de grupo (rostos pequenos). */
export const MAX_GROUP_TILES=28;
/** Rosto menor que isto (parte do lado menor da foto) indica foto de longe ou de grupo. */
const SMALL_FACE=.11;
/**
 * Pedaços quadrados (em pixels) que se sobrepõem e cobrem a foto toda, no máximo `max`.
 * Começa com pedaços de metade do lado menor e os aumenta até caber no limite. Coordenadas 0–1 da foto.
 */
export function tileRegions(width:number,height:number,max=MAX_TILES,part=.5):FaceBox[]{
 if(!(width>0&&height>0))return [];
 const min=Math.min(width,height);
 const axis=(length:number,side:number)=>length<=side+1e-6?1:Math.ceil((length-side*.3)/(side*.7));
 let side=min*part,nx=axis(width,side),ny=axis(height,side);
 while(nx*ny>max&&side<min){side=Math.min(min,side*1.1);nx=axis(width,side);ny=axis(height,side);}
 // Foto muito panorâmica: reduz as colunas/linhas (com menos sobreposição) em vez de passar do limite.
 while(nx*ny>max){if(nx>=ny)nx--;else ny--;}
 const tw=Math.min(1,side/width),th=Math.min(1,side/height),tiles:FaceBox[]=[];
 for(let j=0;j<ny;j++)for(let i=0;i<nx;i++)tiles.push({x:nx>1?i*(1-tw)/(nx-1):(1-tw)/2,y:ny>1?j*(1-th)/(ny-1):(1-th)/2,w:tw,h:th});
 return tiles;
}

const MIN_TILE_SCORE=.6;
/**
 * Um rosto achado só num pedaço é aceito se parece rosto: confiança razoável, proporção quase quadrada,
 * não ocupa o pedaço todo e não está cortado pela borda do pedaço (aí o rosto inteiro aparece em outro pedaço).
 */
export function plausibleTileFace(box:FaceBox,score:number,region:FaceBox,width:number,height:number){
 if(score<MIN_TILE_SCORE)return false;
 const ratio=box.w*width/(box.h*height);if(ratio<.55||ratio>1.8)return false;
 if(box.w>region.w*.9||box.h>region.h*.9)return false;
 const m=.02,e=1e-6;
 if(region.x>e&&box.x-region.x<m*region.w)return false;
 if(region.y>e&&box.y-region.y<m*region.h)return false;
 if(region.x+region.w<1-e&&region.x+region.w-(box.x+box.w)<m*region.w)return false;
 if(region.y+region.h<1-e&&region.y+region.h-(box.y+box.h)<m*region.h)return false;
 return true;
}

/**
 * Rostos da foto, do maior para o menor. `undefined` quando não há detector disponível
 * (aí quem chama usa outro jeito de achar o assunto); `[]` quando o detector olhou e não achou rosto.
 */
export async function detectFaces(blob:Blob):Promise<DetectedFace[]|undefined>{
 const bitmap=await createImageBitmap(blob).catch(()=>null);if(!bitmap)return undefined;
 try{
  const detectors=await mediaPipe();
  if(detectors){
   const canvas=document.createElement('canvas');const context=canvas.getContext('2d');
   if(!context)return undefined;
   const found:Found[]=[];
   const look=(detector:MediaPipeDetector,region:FaceBox,near:boolean,tile=false)=>{
    const sw=region.w*bitmap.width,sh=region.h*bitmap.height,scale=Math.min(1,1280/Math.max(sw,sh));
    canvas.width=Math.max(1,Math.round(sw*scale));canvas.height=Math.max(1,Math.round(sh*scale));
    context.drawImage(bitmap,region.x*bitmap.width,region.y*bitmap.height,sw,sh,0,0,canvas.width,canvas.height);
    for(const detection of detector.detect(canvas).detections){
     const b=detection.boundingBox;if(!b||b.width<=0||b.height<=0)continue;
     const box={x:region.x+b.originX/canvas.width*region.w,y:region.y+b.originY/canvas.height*region.h,w:b.width/canvas.width*region.w,h:b.height/canvas.height*region.h};
     const score=detection.categories?.[0]?.score??0;
     if(tile&&!plausibleTileFace(box,score,region,bitmap.width,bitmap.height))continue;
     mergeFace(found,box,score,near);
    }
   };
   const whole={x:0,y:0,w:1,h:1};
   look(detectors.near,whole,true);
   if(detectors.far)look(detectors.far,whole,false);
   // Também em pedaços (o modelo enxerga melhor rostos que ocupam boa parte da imagem): acha o segundo rosto de um casal
   // e os rostos pequenos de grupos. Só pula quando a foto inteira já achou um único rosto enorme (retrato fechado).
   const closeUp=found.length===1&&found[0].box.w*found[0].box.h>.15;
   if(!closeUp){await breathe();for(const tile of tileRegions(bitmap.width,bitmap.height))look(detectors.near,tile,true,true);}
   // Grupo: o rosto típico (mediana, para um achado falso e grande não atrapalhar) é pequeno. Olha em pedaços menores.
   const min=Math.min(bitmap.width,bitmap.height);
   const sizes=found.map(({box})=>Math.max(box.w*bitmap.width,box.h*bitmap.height)/min).sort((p,q)=>p-q);
   if(sizes.length>=2&&sizes[sizes.length>>1]<SMALL_FACE)for(const [i,tile] of tileRegions(bitmap.width,bitmap.height,MAX_GROUP_TILES,.34).entries()){if(i%6===0)await breathe();look(detectors.near,tile,true,true);}
   canvas.width=canvas.height=1;
   return found.map(({box})=>({x:box.x+box.w/2,y:box.y+box.h/2,size:box.w*box.h,box})).sort((a,b)=>b.size-a.size);
  }
  // Sem MediaPipe: detector nativo do navegador, quando existe.
  const Native=(window as unknown as {FaceDetector?:new(options:{fastMode:boolean;maxDetectedFaces:number})=>{detect:(source:ImageBitmap)=>Promise<{boundingBox:{x:number;y:number;width:number;height:number}}[]>}}).FaceDetector;
  if(!Native)return undefined;
  const faces=await new Native({fastMode:false,maxDetectedFaces:10}).detect(bitmap);
  return faces.map(({boundingBox:b})=>{const box={x:b.x/bitmap.width,y:b.y/bitmap.height,w:b.width/bitmap.width,h:b.height/bitmap.height};return {x:box.x+box.w/2,y:box.y+box.h/2,size:box.w*box.h,box};}).sort((a,b)=>b.size-a.size);
 }catch{return undefined;}finally{bitmap.close();}
}
