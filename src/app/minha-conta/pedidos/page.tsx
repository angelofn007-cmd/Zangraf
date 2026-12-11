import type {CSSProperties} from 'react';
import Link from 'next/link';
import {Ban, Check, CreditCard, Factory, Lock, Package, Printer, Truck, type LucideIcon} from 'lucide-react';
import {getCieloConfig} from '@/lib/server/cielo';
import {authenticationConfigured,getSession} from '@/lib/server/auth';
import {getDatabase} from '@/lib/server/db';
import {payUntil,UNPAID_DAYS} from '@/lib/order-expiry';
import {isCorreiosCode, isProductionStatus, PRODUCTION_DESCRIPTIONS, PRODUCTION_LABELS} from '@/lib/production-status';
export const metadata={title:'Meus pedidos'};

const labels:Record<string,string>={draft:'Enviando arquivos',awaiting_payment:'Aguardando pagamento',paid:'Pagamento confirmado',production:'Imprimindo',shipped:'Enviado',cancelled:'Cancelado'};
/** As etapas do pedido, com as cores da faixa HP. */
const steps:{label:string;icon:LucideIcon;color:string}[]=[
 {label:'Pedido',icon:Package,color:'var(--zg-blue)'},
 {label:'Pagamento',icon:CreditCard,color:'var(--zg-magenta)'},
 {label:'Impressão',icon:Printer,color:'var(--zg-yellow)'},
 {label:'Envio',icon:Truck,color:'var(--zg-green)'},
];
/** Quantas etapas já terminaram em cada situação. */
const reached:Record<string,number>={draft:0,awaiting_payment:1,paid:2,production:2,shipped:4};
/** Na produção, faturado conclui a impressão e enviado conclui tudo. */
const reachedByProduction:Record<string,number>={RECEBIDO:2,OS_GERADA:2,OP_GERADA:2,FATURADO:3,ENVIADO:4};
const eventNames:Record<string,string>={draft:'Pedido criado',awaiting_payment:'Arquivos recebidos',receipt:'Pagamento recebido',paid:'Pagamento confirmado',production:'Aprovado para impressão',shipped:'Pedido enviado',cancelled:'Pedido cancelado'};
const money=new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'});
const when=(value:string|Date)=>new Date(value).toLocaleString('pt-BR',{day:'2-digit',month:'short',hour:'2-digit',minute:'2-digit',timeZone:'America/Sao_Paulo'});

type Event={order_id:string;kind:string;status:string;detail:string|null;localizador:string|null;source:string;created_at:string};
/** O cliente vê o que aconteceu, sem os detalhes internos da equipe (anotações e valores ficam no painel). */
function eventText(event:Event){
 if(event.kind==='producao'&&isProductionStatus(event.status))return {title:PRODUCTION_LABELS[event.status],text:event.localizador?`Código de rastreio: ${event.localizador}`:PRODUCTION_DESCRIPTIONS[event.status]};
 return {title:eventNames[event.status]??'Atualização do pedido',text:''};
}

async function timelines(userId:string,orderIds:string[]){
 if(!orderIds.length)return new Map<string,Event[]>();
 try{
  const result=await getDatabase().query<Event>(`SELECT e.order_id,e.kind,e.status,e.detail,e.localizador,e.source,e.created_at FROM zangraf_order_events e JOIN zangraf_orders o ON o.id=e.order_id
   WHERE o.user_id=$1 AND e.order_id IN (${orderIds.map((_,i)=>'$'+(i+2)).join(',')}) ORDER BY e.created_at,e.id`,[userId,...orderIds]);
  const map=new Map<string,Event[]>();
  for(const event of result.rows){
   // Anotações da equipe repetem a situação: no histórico do cliente aparece só a mudança.
   if(event.source==='admin'&&event.detail?.startsWith('Anotação:'))continue;
   if(event.kind==='entrega')continue;
   map.set(event.order_id,[...(map.get(event.order_id)??[]),event]);
  }
  return map;
 }catch{return new Map<string,Event[]>();}
}

export default async function Page(){
 const session=authenticationConfigured()?await getSession():null;
 const orders=session?(await getDatabase().query(`SELECT o.id,o.status,o.total_cents,o.created_at,o.sax_os,o.production_status,o.production_status_at,o.sax_localizador FROM zangraf_orders o WHERE o.user_id=$1 AND NOT (o.status='cancelled' AND o.sax_os IS NULL AND NOT EXISTS (SELECT 1 FROM zangraf_receipts r WHERE r.order_id=o.id)) ORDER BY o.created_at DESC LIMIT 100`,[session.user.id])).rows:[];
 if(!orders.length)return <div className="ca-empty">
  <span className="ca-printer" aria-hidden="true"><Printer size={56} strokeWidth={1.3}/><i/></span>
  <h2>Nenhum pedido ainda</h2>
  <p>Quando seu álbum for para a impressão, você acompanha tudo por aqui.</p>
  <Link className="ca-button" href="/albuns">Ver álbuns</Link>
 </div>;
 const history=await timelines(session!.user.id,orders.slice(0,20).map(order=>String(order.id)));
 const cielo=getCieloConfig();
 const online=Boolean(cielo);
 return <div className="ca-orders">{orders.map((order,index)=>{
  const production=isProductionStatus(order.production_status)?order.production_status:null;
  const cancelled=order.status==='cancelled'||production==='CANCELADO';
  const done=Math.max(reached[order.status]??0,production?reachedByProduction[production]??0:0);
  const label=production&&production!=='CANCELADO'&&order.status!=='shipped'?PRODUCTION_LABELS[production]:production==='CANCELADO'?PRODUCTION_LABELS.CANCELADO:labels[order.status]||'Em análise';
  const events=history.get(String(order.id))??[];
  const tracking=order.sax_localizador?String(order.sax_localizador):null;
  return <article className={'ca-order'+(cancelled?' is-cancelled':'')} key={order.id} style={{'--i':index} as CSSProperties}>
   <header>
    <div><h3>Pedido #{String(order.id).slice(0,8).toUpperCase()}</h3><p>{new Date(order.created_at).toLocaleDateString('pt-BR',{day:'2-digit',month:'short',year:'numeric',timeZone:'America/Sao_Paulo'})}{order.sax_os?` · OS ${order.sax_os}`:''}</p></div>
    <div className="ca-order-total"><strong>{order.total_cents===null?'A confirmar':money.format(Number(order.total_cents)/100)}</strong><span className="ca-badge" data-status={cancelled?'cancelled':order.status}>{cancelled&&<Ban size={13} aria-hidden="true"/>}{label}</span></div>
   </header>
   {!cancelled&&<ol className="ca-steps" aria-label={`Andamento: ${label}`} style={{'--done':done} as CSSProperties}>
    {steps.map(({label,icon:Icon,color},i)=>{const state=i<done?'done':i===done?'current':'next';
     return <li key={label} data-state={state} style={{'--c':color,'--s':i} as CSSProperties}>
      <span className="ca-step-dot">{state==='done'?<Check size={16} strokeWidth={2.6} aria-hidden="true"/>:<Icon size={16} aria-hidden="true"/>}</span>
      <small>{label}</small>
     </li>;})}
   </ol>}
   {online&&!cancelled&&order.status==='awaiting_payment'&&order.total_cents!==null&&<div className="ca-pay">
    <p>Pague pelo site com {cielo?.sop?'Pix ou cartão':'Pix'} até <strong>{payUntil(order.created_at).toLocaleDateString('pt-BR',{day:'2-digit',month:'long',timeZone:'America/Sao_Paulo'})}</strong>. A produção começa assim que o pagamento é confirmado; sem pagamento em {UNPAID_DAYS} dias, o pedido é cancelado.</p>
    <Link className="ca-button" href={`/minha-conta/pedidos/${order.id}/pagar`}><Lock size={16} aria-hidden="true"/>Pagar agora</Link>
   </div>}
   {(production||tracking)&&<div className="ca-production">
    <Factory size={18} aria-hidden="true"/>
    <div>
     {production&&<p><strong>Na produção:</strong> {PRODUCTION_LABELS[production]}{order.production_status_at?` · ${when(order.production_status_at)}`:''}</p>}
     {tracking&&<p><strong>Rastreio:</strong> <span className="ca-tracking">{tracking}</span>{isCorreiosCode(tracking)&&<> · <a href="https://rastreamento.correios.com.br/app/index.php" target="_blank" rel="noopener noreferrer">acompanhar nos Correios</a></>}</p>}
    </div>
   </div>}
   {events.length>0&&<details className="ca-history">
    <summary>Histórico do pedido ({events.length})</summary>
    <ol>{events.map((event,i)=>{const {title,text}=eventText(event);return <li key={i} data-kind={event.kind}>
     <time>{when(event.created_at)}</time><div><strong>{title}</strong>{text&&<small>{text}</small>}</div>
    </li>;})}</ol>
   </details>}
  </article>;
 })}</div>;
}
