import 'server-only';
import {randomBytes, randomUUID} from 'node:crypto';
import {deleteObjects, getObject, putObject} from './storage';
import sharp from 'sharp';
import {getDatabase} from './db';
import {AdminError} from './admin-access';
import {recordLayoutApproval} from './acceptances';
import {emailConfigured, sendEmail} from './email';
import {decisionEmail} from '@/lib/approval-email';
import {APPROVAL_BUDGET_BYTES, APPROVAL_USER_BUDGET_BYTES, APPROVAL_DAYS, MAX_COMMENTS, MAX_COMMENT_LENGTH, MAX_NAME_LENGTH, MAX_PREVIEW_BYTES, MAX_PREVIEW_SIDE, canEditNotes, canSubmitChanges, cleanText, countRequests, encodePin, encodePhoto, groupRequests, validatePages, type ApprovalComment, type ApprovalStatus, type PhotoBox, type OwnerApproval, type PublicApproval} from '@/lib/approval';

type StoredPage={index:number;label:string;pathname:string|null;width:number;height:number;size:number;photos?:PhotoBox[];spine?:number};
/** Versão que está subindo: só substitui a publicada quando todas as prévias chegam (publishApproval). */
type PendingVersion={version:number;albumName:string;pages:StoredPage[];bytes:number};
type ShareRow={id:string;token:string;user_id:string;project_id:string;album_name:string;version:number;pages:StoredPage[];bytes:string;status:ApprovalStatus;approved_by:string|null;approved_at:Date|null;expires_at:Date;updated_at:Date;pending:PendingVersion|null};

const expiresAt=()=>new Date(Date.now()+APPROVAL_DAYS*24*60*60*1000);
const blobPaths=(pages:StoredPage[])=>pages.map(p=>p.pathname).filter((p):p is string=>!!p);
/** Prévias publicadas e as da versão pendente. */
const allBlobPaths=(row:Pick<ShareRow,'pages'|'pending'>)=>[...blobPaths(row.pages||[]),...blobPaths(row.pending?.pages||[])];
/** Bytes guardados (publicados + pendentes) de links ainda válidos. */
const USED_BYTES_SQL="COALESCE(sum(bytes+COALESCE(CAST(pending->>'$.bytes' AS SIGNED),0)),0) AS bytes FROM zangraf_album_shares WHERE expires_at>now()";
async function removeBlobs(paths:string[]){if(paths.length)await deleteObjects(paths).catch(()=>undefined);}

function toPublic(row:ShareRow,comments:ApprovalComment[]):PublicApproval{
 return {albumName:row.album_name,version:row.version,status:row.status,approvedBy:row.approved_by,approvedAt:row.approved_at?.toISOString()??null,expiresAt:row.expires_at.toISOString(),
  pages:row.pages.map(({index,label,width,height,photos,spine})=>({index,label,width,height,photos:photos||[],...(spine?{spine}:{})})),comments};
}
async function commentsOf(shareId:string):Promise<ApprovalComment[]>{
 const result=await getDatabase().query('SELECT id,version,page,author,body,created_at FROM zangraf_album_comments WHERE share_id=$1 ORDER BY created_at',[shareId]);
 return result.rows.map(r=>({id:r.id,version:r.version,page:r.page,author:r.author,body:r.body,createdAt:r.created_at.toISOString()}));
}

/** Apaga links vencidos e as prévias deles. Chamado de vez em quando, ao criar versões. */
export async function purgeExpiredApprovals(){
 const db=getDatabase();
 const expired=await db.query<ShareRow>('SELECT id,pages,pending FROM zangraf_album_shares WHERE expires_at<now() LIMIT 20');
 if(!expired.rowCount)return;
 const ids=expired.rows.map(r=>r.id);
 await db.query(`DELETE FROM zangraf_album_shares WHERE id IN (${ids.map((_,i)=>'$'+(i+1)).join(',')}) AND expires_at<now()`,ids);
 await removeBlobs(expired.rows.flatMap(allBlobPaths));
}

export async function ownerApproval(userId:string,projectId:string):Promise<OwnerApproval|null>{
 const found=await getDatabase().query<ShareRow>('SELECT * FROM zangraf_album_shares WHERE user_id=$1 AND project_id=$2 AND expires_at>now()',[userId,projectId]);
 const row=found.rows[0];if(!row)return null;
 const pending=row.pending?{done:row.pending.pages.filter(p=>p.pathname).length,total:row.pending.pages.length}:null;
 return {...toPublic(row,await commentsOf(row.id)),id:row.id,token:row.token,updatedAt:row.updated_at.toISOString(),pending,notifyTo:emailConfigured()?maskEmail(await ownerEmail(row.user_id)):null};
}
async function ownerEmail(userId:string):Promise<string|null>{
 const found=await getDatabase().query('SELECT email FROM `user` WHERE id=$1',[userId]);
 return found.rows[0]?.email||null;
}
/** "angelo@gmail.com" → "an•••@gmail.com": o painel mostra para onde vão os avisos sem expor o endereço inteiro. */
function maskEmail(email:string|null){
 if(!email)return null;const [name,domain]=email.split('@');if(!domain)return null;
 return `${name.slice(0,2)}•••@${domain}`;
}

/**
 * Começa uma versão nova. O link continua o mesmo e o cliente segue vendo a versão publicada
 * até a nova chegar inteira (publishApproval). Os comentários antigos ficam guardados com o número da versão.
 */
export async function startApprovalVersion(userId:string,body:Record<string,unknown>){
 const projectId=cleanText(body.projectId,80);const albumName=cleanText(body.albumName,100)||'Meu álbum';
 if(!projectId)throw new AdminError('Projeto inválido.',400);
 let pages;try{pages=validatePages(body.pages);}catch(error){throw new AdminError((error as Error).message,400);}
 await purgeExpiredApprovals().catch(()=>undefined);
 const stored:StoredPage[]=pages.map(p=>({...p,pathname:null,width:0,height:0,size:0}));
 const client=await getDatabase().connect();let old:string[]=[];let row:ShareRow;let version:number;
 try{
  await client.query('BEGIN');
  const existing=await client.query<ShareRow>('SELECT * FROM zangraf_album_shares WHERE user_id=$1 AND project_id=$2 FOR UPDATE',[userId,projectId]);
  const current=existing.rows[0];
  if(current&&current.expires_at>new Date()){
   // Uma versão pendente anterior (envio interrompido) é descartada; a publicada continua no ar.
   old=blobPaths(current.pending?.pages||[]);
   if(current.status==='uploading')old.push(...blobPaths(current.pages));
   version=current.status==='uploading'?current.version:current.version+1;
   const pending:PendingVersion={version,albumName,pages:stored,bytes:0};
   await client.query(`UPDATE zangraf_album_shares SET pending=$2,${current.status==='uploading'?"pages='[]',bytes=0,":''}expires_at=$3,updated_at=now() WHERE id=$1`,[current.id,JSON.stringify(pending),expiresAt()]);
   row=(await client.query<ShareRow>('SELECT * FROM zangraf_album_shares WHERE id=$1',[current.id])).rows[0];
  }else{
   if(current){old=allBlobPaths(current);await client.query('DELETE FROM zangraf_album_shares WHERE id=$1',[current.id]);}
   version=1;
   const pending:PendingVersion={version,albumName,pages:stored,bytes:0};
   const id=randomUUID();
   await client.query("INSERT INTO zangraf_album_shares(id,token,user_id,project_id,album_name,pages,pending,expires_at) VALUES($1,$2,$3,$4,$5,'[]',$6,$7)",[id,randomBytes(24).toString('base64url'),userId,projectId,albumName,JSON.stringify(pending),expiresAt()]);
   row=(await client.query<ShareRow>('SELECT * FROM zangraf_album_shares WHERE id=$1',[id])).rows[0];
  }
  await client.query('COMMIT');
 }catch(error){await client.query('ROLLBACK');throw error;}finally{client.release();}
 await removeBlobs(old);
 return {id:row.id,token:row.token,version};
}

/** Recebe a prévia JPG de uma lâmina da versão que está sendo enviada. */
export async function uploadApprovalPage(userId:string,shareId:string,position:number,bytes:Buffer){
 if(bytes.length<100||bytes.length>MAX_PREVIEW_BYTES)throw new AdminError('Prévia muito grande.',413);
 let meta;try{meta=await sharp(bytes,{limitInputPixels:20_000_000}).metadata();}catch{throw new AdminError('Prévia inválida.',400);}
 if(meta.format!=='jpeg'||!meta.width||!meta.height||meta.width>MAX_PREVIEW_SIDE||meta.height>MAX_PREVIEW_SIDE)throw new AdminError('Prévia inválida.',400);
 const client=await getDatabase().connect();let replaced:string|null=null;let pathname='';
 try{
  await client.query('BEGIN');
  const lock=await client.query("SELECT GET_LOCK(CONCAT('zangraf-approval:',$1),10) AS ok",[userId]);
  if(Number(lock.rows[0].ok)!==1)throw new AdminError('O envio está ocupado. Tente novamente em instantes.',503);
  const found=await client.query<ShareRow>("SELECT * FROM zangraf_album_shares WHERE id=$1 AND user_id=$2 AND pending IS NOT NULL AND expires_at>now() FOR UPDATE",[shareId,userId]);
  const row=found.rows[0];const pending=row?.pending;
  if(!row||!pending||!Number.isInteger(position)||position<0||position>=pending.pages.length)throw new AdminError('Envio de prévia não autorizado.',404);
  const previous=pending.pages[position].size;
  const used=await client.query('SELECT '+USED_BYTES_SQL);
  if(Number(used.rows[0].bytes)-previous+bytes.length>APPROVAL_BUDGET_BYTES)throw new AdminError('O espaço para aprovações está cheio no momento. Tente mais tarde ou fale com a Zangraf.',507);
  const mine=await client.query('SELECT '+USED_BYTES_SQL+' AND user_id=$1',[userId]);
  if(Number(mine.rows[0].bytes)-previous+bytes.length>APPROVAL_USER_BUDGET_BYTES)throw new AdminError('Você atingiu o limite de espaço para aprovações. Encerre links antigos e tente de novo.',507);
  pathname=`aprovacoes/${row.id}/v${pending.version}/${position}-${randomUUID().slice(0,8)}.jpg`;
  await putObject(pathname,bytes,'image/jpeg');
  replaced=pending.pages[position].pathname;
  const next:PendingVersion={...pending,pages:pending.pages.map((p,i)=>i===position?{...p,pathname,width:meta.width!,height:meta.height!,size:bytes.length}:p),bytes:pending.bytes-previous+bytes.length};
  await client.query('UPDATE zangraf_album_shares SET pending=$2,updated_at=now() WHERE id=$1',[row.id,JSON.stringify(next)]);
  await client.query('COMMIT');
 }catch(error){await client.query('ROLLBACK');if(pathname)await removeBlobs([pathname]);throw error;}finally{client.release();}
 if(replaced)await removeBlobs([replaced]);
}

/** Troca a versão publicada pela pendente (completa) e só então apaga as prévias antigas. */
export async function publishApproval(userId:string,shareId:string){
 const client=await getDatabase().connect();let old:string[]=[];
 try{
  await client.query('BEGIN');
  const found=await client.query<ShareRow>("SELECT * FROM zangraf_album_shares WHERE id=$1 AND user_id=$2 FOR UPDATE",[shareId,userId]);
  const row=found.rows[0];if(!row)throw new AdminError('Aprovação não encontrada.',404);
  const pending=row.pending;
  if(!pending){
   // Já publicada (clique repetido) — nada a fazer.
   if(row.status!=='uploading'){await client.query('COMMIT');return;}
   throw new AdminError('Ainda faltam prévias de algumas lâminas. Envie novamente.',409);
  }
  if(pending.pages.some(p=>!p.pathname))throw new AdminError('Ainda faltam prévias de algumas lâminas. Envie novamente.',409);
  old=blobPaths(row.pages);
  await client.query("UPDATE zangraf_album_shares SET album_name=$2,version=$3,pages=$4,bytes=$5,pending=NULL,status='waiting',approved_by=NULL,approved_at=NULL,updated_at=now() WHERE id=$1",[row.id,pending.albumName,pending.version,JSON.stringify(pending.pages),pending.bytes]);
  await client.query('COMMIT');
 }catch(error){await client.query('ROLLBACK');throw error;}finally{client.release();}
 await removeBlobs(old);
}

async function publicRow(token:string){
 if(!/^[A-Za-z0-9_-]{20,64}$/.test(token))return null;
 const found=await getDatabase().query<ShareRow>("SELECT * FROM zangraf_album_shares WHERE token=$1 AND expires_at>now()",[token]);
 return found.rows[0]||null;
}

/** Álbum como o cliente vê. Enquanto uma versão nova está subindo, mostra o aviso de atualização. */
export async function publicApproval(token:string):Promise<PublicApproval|null>{
 const row=await publicRow(token);if(!row)return null;
 return toPublic(row,await commentsOf(row.id));
}

/** Prévia de uma lâmina da versão publicada e o número dessa versão (as prévias de uma versão nunca mudam). */
export async function publicApprovalImage(token:string,position:number,highlight:number[]=[]){
 const row=await publicRow(token);
 if(!row||row.status==='uploading'||!Number.isInteger(position)||!row.pages[position]?.pathname)return null;
 const object=await getObject(row.pages[position].pathname!);
 if(!object)return null;
 const boxes=(row.pages[position].photos||[]).filter(b=>highlight.includes(b.n));
 if(!boxes.length)return {stream:object.stream as ReadableStream,version:row.version};
 const bytes=Buffer.from(await new Response(object.stream as ReadableStream).arrayBuffer());
 return {stream:new Blob([new Uint8Array(await highlightPhotos(bytes,boxes))]).stream(),version:row.version};
}

/** Escurece a lâmina e destaca as fotos pedidas, com o número de cada uma (imagem do e-mail do fotógrafo). */
async function highlightPhotos(bytes:Buffer,boxes:PhotoBox[]){
 const base=sharp(bytes).resize({width:1120,withoutEnlargement:true});
 const {data,info}=await base.toBuffer({resolveWithObject:true});
 const W=info.width,H=info.height,line=Math.max(4,Math.round(W/190)),r=Math.max(15,Math.round(W/46));
 const rect=(b:PhotoBox)=>({x:Math.round(b.x*W),y:Math.round(b.y*H),w:Math.round(b.w*W),h:Math.round(b.h*H)});
 const holes=boxes.map(b=>{const q=rect(b);return `M${q.x} ${q.y}h${q.w}v${q.h}h${-q.w}Z`;}).join('');
 const marks=boxes.map(b=>{const q=rect(b),cx=q.x+line+r+6,cy=q.y+line+r+6;
  return `<rect x="${q.x+line/2}" y="${q.y+line/2}" width="${Math.max(0,q.w-line)}" height="${Math.max(0,q.h-line)}" fill="none" stroke="#fdf153" stroke-width="${line}"/>`+
   `<circle cx="${cx}" cy="${cy}" r="${r}" fill="#e81aa5" stroke="#fff" stroke-width="${Math.max(2,line/2)}"/>`+
   `<text x="${cx}" y="${cy}" dy=".36em" text-anchor="middle" font-family="Arial,Helvetica,sans-serif" font-weight="700" font-size="${Math.round(r*1.1)}" fill="#fff">${b.n}</text>`;}).join('');
 const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><path fill-rule="evenodd" fill="#1d1e20" fill-opacity=".5" d="M0 0H${W}V${H}H0Z${holes}"/>${marks}</svg>`;
 return sharp(data).composite([{input:Buffer.from(svg)}]).jpeg({quality:82,mozjpeg:true}).toBuffer();
}

export type ClientDecision={shareId:string;kind:'approved'|'changes'};

/**
 * O que o cliente final faz pelo link: anotar (comment), desfazer uma anotação (remove),
 * enviar os ajustes (submit) ou aprovar (approve). As duas decisões devolvem o aviso a mandar ao fotógrafo.
 */
export async function clientAction(token:string,body:Record<string,unknown>):Promise<{approval:PublicApproval;decision:ClientDecision|null}>{
 const author=cleanText(body.name,MAX_NAME_LENGTH);
 const client=await getDatabase().connect();let decision:ClientDecision|null=null;
 try{
  await client.query('BEGIN');
  const found=await client.query<ShareRow>("SELECT * FROM zangraf_album_shares WHERE token=$1 AND expires_at>now() FOR UPDATE",[token]);
  const row=found.rows[0];
  if(!row)throw new AdminError('Este link não está mais disponível.',404);
  if(row.status==='uploading')throw new AdminError('O fotógrafo está enviando uma versão nova. Esta página atualiza sozinha em instantes.',409);
  const decide=body.action==='approve'||body.action==='submit';
  if(decide&&!author)throw new AdminError('Escreva seu nome para continuar.',400);
  if(decide&&Number(body.version)!==row.version)throw new AdminError('Há uma versão mais nova deste álbum. Atualize a página.',409);
  if(body.action==='approve'){
   if(row.status!=='approved'){
    await client.query("UPDATE zangraf_album_shares SET status='approved',approved_by=$2,approved_at=now(),updated_at=now() WHERE id=$1",[row.id,author]);
    // Registro permanente: continua depois que o link de 30 dias vence.
    await recordLayoutApproval(client,{origin:'link',userId:row.user_id,projectId:row.project_id,version:String(row.version),approvedBy:author,reference:{link:row.id,files:blobPaths(row.pages)}});
    decision={shareId:row.id,kind:'approved'};
   }
  }else if(body.action==='submit'){
   const changes=countRequests(groupRequests(toPublic(row,await commentsOf(row.id))));
   if(!canSubmitChanges(row.status,changes))throw new AdminError(changes?'Este álbum já foi aprovado.':'Marque pelo menos um ajuste antes de enviar.',409);
   await client.query("UPDATE zangraf_album_shares SET status='changes',approved_by=$2,approved_at=now(),updated_at=now() WHERE id=$1",[row.id,author]);
   decision={shareId:row.id,kind:'changes'};
  }else if(body.action==='remove'){
   if(!canEditNotes(row.status))throw new AdminError('Este álbum já foi aprovado.',409);
   if(typeof body.comment!=='string'||!/^[a-f0-9-]{36}$/i.test(body.comment))throw new AdminError('Anotação inválida.',400);
   await client.query('DELETE FROM zangraf_album_comments WHERE id=$1 AND share_id=$2 AND version=$3',[body.comment,row.id,row.version]);
  }else if(body.action==='comment'){
   if(!canEditNotes(row.status))throw new AdminError('Este álbum já foi aprovado.',409);
   const like=body.like===true;
   const note=cleanText(body.body,MAX_COMMENT_LENGTH).replace(/^@(like|pin:|foto:)/,'');
   if(!like&&!note)throw new AdminError('Escreva o pedido antes de enviar.',400);
   if(!Number.isInteger(body.page)||!row.pages.some(p=>p.index===body.page))throw new AdminError('Lâmina inválida.',400);
   // Pedido sobre uma foto numerada da lâmina (1 a 10): o número precisa existir nessa lâmina.
   const photos=row.pages.find(p=>p.index===body.page)?.photos?.length||0;
   const photo=Number.isInteger(body.photo)&&Number(body.photo)>=1&&Number(body.photo)<=photos?encodePhoto(body.photo):'';
   const text=like?('@like '+note).trim():(photo||encodePin(body.pin))+note;
   const count=await client.query('SELECT count(*) AS n FROM zangraf_album_comments WHERE share_id=$1',[row.id]);
   if(Number(count.rows[0].n)>=MAX_COMMENTS)throw new AdminError('Este álbum já recebeu o máximo de anotações. Fale direto com o fotógrafo.',429);
   await client.query('INSERT INTO zangraf_album_comments(id,share_id,version,page,author,body) VALUES($1,$2,$3,$4,$5,$6)',[randomUUID(),row.id,row.version,body.page,author||'Cliente',text]);
  }else throw new AdminError('Ação inválida.',400);
  await client.query('COMMIT');
 }catch(error){await client.query('ROLLBACK');throw error;}finally{client.release();}
 return {approval:(await publicApproval(token))!,decision};
}

/**
 * Avisa o fotógrafo da decisão do cliente, por e-mail. Roda depois da resposta (after):
 * uma falha no envio nunca desfaz a decisão, que continua visível no painel de aprovação.
 */
export async function notifyDecision({shareId,kind}:ClientDecision){
 if(!emailConfigured()||!process.env.BETTER_AUTH_URL)return;
 const found=await getDatabase().query<ShareRow&{email:string}>('SELECT s.*,u.email FROM zangraf_album_shares s JOIN `user` u ON u.id=s.user_id WHERE s.id=$1',[shareId]);
 const row=found.rows[0];if(!row?.email||row.status==='uploading')return;
 const base=new URL(process.env.BETTER_AUTH_URL).origin;
 const approval=toPublic(row,await commentsOf(row.id));
 const email=decisionEmail({kind,albumName:row.album_name,decidedBy:row.approved_by||'',decidedAt:row.approved_at||new Date(),totalPages:row.pages.length,groups:groupRequests(approval),
  pageImage:(position,photos)=>`${base}/api/aprovar/${row.token}/pagina/${position}?v=${row.version}${photos?.length?`&fotos=${photos.join(',')}`:''}`,
  editorUrl:/^[a-f0-9-]{36}$/i.test(row.project_id)?`${base}/diagramador?projeto=${row.project_id}`:`${base}/diagramador`,logoUrl:`${base}/brand/zangraf-660.png`});
 await sendEmail({to:row.email,...email});
}

/** O fotógrafo encerra o link antes do prazo. */
export async function deleteApproval(userId:string,shareId:string){
 const db=getDatabase();
 const removed=await db.query<ShareRow>('SELECT pages,pending FROM zangraf_album_shares WHERE id=$1 AND user_id=$2',[shareId,userId]);
 if(!removed.rowCount)return;
 await db.query('DELETE FROM zangraf_album_shares WHERE id=$1 AND user_id=$2',[shareId,userId]);
 await removeBlobs(removed.rows.flatMap(allBlobPaths));
}
