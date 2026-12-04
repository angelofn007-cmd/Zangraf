/** Regras da aprovação pelo cliente final, compartilhadas entre o navegador e o servidor. */

export type ApprovalStatus='uploading'|'waiting'|'changes'|'approved';
/** Foto numerada numa lâmina (1 a 10, na ordem de leitura), com a posição em fração da lâmina (0–1). */
export type PhotoBox={n:number;x:number;y:number;w:number;h:number};
export type ApprovalPage={index:number;label:string;width:number;height:number;photos?:PhotoBox[];
 /** Só na capa inteira (verso + dorso + frente numa imagem): largura do dorso, em fração da largura da capa. */ spine?:number};
export type ApprovalComment={id:string;version:number;page:number;author:string;body:string;createdAt:string};
/** O que o cliente final vê pelo link. */
export type PublicApproval={albumName:string;version:number;status:ApprovalStatus;approvedBy:string|null;approvedAt:string|null;expiresAt:string;pages:ApprovalPage[];comments:ApprovalComment[]};
/** O que o fotógrafo vê no Diagramador. */
export type OwnerApproval=PublicApproval&{id:string;token:string;updatedAt:string;
 /** Versão subindo: quantas prévias já chegaram. */ pending:{done:number;total:number}|null;
 /** Para onde vão os avisos (e-mail mascarado); null quando o e-mail do site não está configurado. */ notifyTo:string|null};

export const APPROVAL_DAYS=30;
/** Espaço total das prévias de aprovação (todas as contas) e o limite por conta. */
export const APPROVAL_BUDGET_BYTES=200*1024*1024*1024;
export const APPROVAL_USER_BUDGET_BYTES=5*1024*1024*1024;
export const MAX_APPROVAL_PAGES=120;
export const MAX_PREVIEW_BYTES=1536*1024;
export const MAX_PREVIEW_SIDE=2400;
export const MAX_COMMENTS=400;
export const MAX_COMMENT_LENGTH=1000;
export const MAX_NAME_LENGTH=60;
export const MAX_NUMBERED_PHOTOS=10;
/** O que o cliente pode pedir para uma foto (ou para a lâmina toda). */
export const REQUEST_ACTIONS=['Trocar esta foto','Aumentar','Diminuir','Tirar esta foto','Mudar de lugar','Outro'] as const;
export const PAGE_REQUEST_ACTIONS=['Trocar o layout','Mudar a ordem','Tirar esta lâmina','Outro'] as const;

export const STATUS_LABEL:Record<ApprovalStatus,string>={
 uploading:'Enviando prévias',
 waiting:'Aguardando o cliente',
 changes:'Cliente pediu ajustes',
 approved:'Aprovado pelo cliente',
};

/** Tira espaços extras e caracteres de controle; devolve vazio se não sobrar texto. */
export function cleanText(value:unknown,max:number):string{
 if(typeof value!=='string')return '';
 return value.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g,'').replace(/[ \t]+/g,' ').replace(/\n{3,}/g,'\n\n').trim().slice(0,max);
}

/** Valida as páginas enviadas pelo Diagramador ao criar uma versão. */
/** Fotos numeradas de uma lâmina: no máximo 10, posições entre 0 e 1. Lista inválida vira vazia (a lâmina segue sem números). */
export function validatePhotos(value:unknown):PhotoBox[]{
 if(!Array.isArray(value))return [];
 const ok=(v:unknown)=>typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=1;
 const boxes=value.slice(0,MAX_NUMBERED_PHOTOS).map((box,i)=>{const b=box as Record<string,unknown>;return ok(b.x)&&ok(b.y)&&ok(b.w)&&ok(b.h)?{n:i+1,x:Number(b.x),y:Number(b.y),w:Number(b.w),h:Number(b.h)}:null;});
 return boxes.every(Boolean)?boxes as PhotoBox[]:[];
}

export function validatePages(value:unknown):{index:number;label:string;photos:PhotoBox[];spine?:number}[]{
 if(!Array.isArray(value)||!value.length||value.length>MAX_APPROVAL_PAGES)throw new Error('Lista de lâminas inválida.');
 const seen=new Set<number>();
 return value.map(item=>{
  const page=item as {index?:unknown;label?:unknown};
  if(!Number.isInteger(page.index)||Number(page.index)<-2||Number(page.index)>=MAX_APPROVAL_PAGES||seen.has(Number(page.index)))throw new Error('Lista de lâminas inválida.');
  seen.add(Number(page.index));
  const label=cleanText(page.label,40);if(!label)throw new Error('Lista de lâminas inválida.');
  const spine=Number((item as {spine?:unknown}).spine);
  return {index:Number(page.index),label,photos:validatePhotos((item as {photos?:unknown}).photos),...(page.index===-1&&spine>0&&spine<.5?{spine:Math.round(spine*1e4)/1e4}:{})};
 });
}

/**
 * O cliente anota ajustes à vontade (o status não muda) e, no fim, decide:
 * "Enviar ajustes" (status changes) ou "Aprovar álbum" (approved). Só a decisão avisa o fotógrafo.
 * approved_by/approved_at guardam quem decidiu e quando, nos dois casos.
 */
export function canSubmitChanges(status:ApprovalStatus,changes:number){return changes>0&&(status==='waiting'||status==='changes');}
/** O cliente pode anotar e desfazer anotações até aprovar. */
export function canEditNotes(status:ApprovalStatus){return status==='waiting'||status==='changes';}

/** Link de WhatsApp com a mensagem pronta para o cliente. */
export function whatsappShareUrl(link:string,albumName:string){
 const text=`Oi! O álbum "${albumName}" está pronto para você ver. Folheie, marque o que quiser mudar e aprove por aqui: ${link}`;
 return 'https://wa.me/?text='+encodeURIComponent(text);
}

/**
 * Comentários guardam marcações simples no começo do texto, sem mudar o banco:
 * "@like" = o cliente gostou da lâmina; "@foto:3 " = pedido sobre a foto 3 da lâmina;
 * "@pin:x,y " = ponto marcado na lâmina (0–1), dos pedidos antigos.
 */
export type ParsedComment={like:boolean;pin:{x:number;y:number}|null;photo:number|null;text:string};
export function parseComment(body:string):ParsedComment{
 if(body.startsWith('@like'))return {like:true,pin:null,photo:null,text:body.slice(5).trim()};
 const photo=/^@foto:(10|[1-9]) ?/.exec(body);
 if(photo)return {like:false,pin:null,photo:Number(photo[1]),text:body.slice(photo[0].length)};
 const match=/^@pin:(0(?:\.\d+)?|1(?:\.0+)?),(0(?:\.\d+)?|1(?:\.0+)?) ?/.exec(body);
 if(match)return {like:false,pin:{x:Number(match[1]),y:Number(match[2])},photo:null,text:body.slice(match[0].length)};
 return {like:false,pin:null,photo:null,text:body};
}
export function encodePhoto(photo:unknown):string{
 return Number.isInteger(photo)&&Number(photo)>=1&&Number(photo)<=MAX_NUMBERED_PHOTOS?`@foto:${Number(photo)} `:'';
}
/** Como o pedido aparece para quem vai arrumar: "Foto 3 · Trocar esta foto: quero com a vovó". */
export function requestTitle(parsed:ParsedComment){return parsed.photo?`Foto ${parsed.photo}`:parsed.pin?'Ponto marcado':'Lâmina toda';}

/** Separa "Trocar esta foto: com a vovó" em ação e detalhe. Texto livre ("Outro") fica todo no detalhe. */
export function splitRequest(text:string):{action:string;detail:string}{
 for(const action of [...REQUEST_ACTIONS,...PAGE_REQUEST_ACTIONS]){
  if(action==='Outro')continue;
  if(text===action)return {action,detail:''};
  if(text.startsWith(action+': '))return {action,detail:text.slice(action.length+2).trim()};
 }
 return {action:'Outro',detail:text.trim()};
}

export type RequestItem={id:string;photo:number|null;action:string;detail:string;author:string;createdAt:string};
export type RequestGroup={page:number;position:number;label:string;photos:PhotoBox[];items:RequestItem[]};
/** Pedidos de ajuste da versão atual, por lâmina, na ordem do álbum (e por número de foto dentro da lâmina). */
export function groupRequests(approval:Pick<PublicApproval,'pages'|'comments'|'version'>):RequestGroup[]{
 const groups:RequestGroup[]=[];
 approval.pages.forEach((page,position)=>{
  const items=approval.comments.filter(c=>c.page===page.index&&c.version===approval.version).map(c=>({c,parsed:parseComment(c.body)})).filter(({parsed})=>!parsed.like)
   .map(({c,parsed})=>({id:c.id,photo:parsed.photo,...splitRequest(parsed.text),author:c.author,createdAt:c.createdAt}))
   .sort((a,b)=>(a.photo??0)-(b.photo??0));
  if(items.length)groups.push({page:page.index,position,label:page.label,photos:page.photos||[],items});
 });
 return groups;
}
export const countRequests=(groups:RequestGroup[])=>groups.reduce((sum,g)=>sum+g.items.length,0);

export function encodePin(pin:unknown):string{
 const p=pin as {x?:unknown;y?:unknown}|null;
 if(!p||typeof p.x!=='number'||typeof p.y!=='number'||!(p.x>=0&&p.x<=1&&p.y>=0&&p.y<=1))return '';
 return `@pin:${p.x.toFixed(3)},${p.y.toFixed(3)} `;
}

/** Link de e-mail com a mensagem pronta para o cliente. */
export function emailShareUrl(link:string,albumName:string,to=''){
 const subject=`Seu álbum "${albumName}" está pronto para aprovação`;
 const body=`Olá!\n\nSeu álbum "${albumName}" está pronto para você ver.\n\nAbra o link, folheie as lâminas, toque no que quiser mudar e deixe sua observação. Quando estiver tudo certo, é só aprovar:\n\n${link}\n\nNão precisa criar conta.`;
 return `mailto:${encodeURIComponent(to.trim())}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}
