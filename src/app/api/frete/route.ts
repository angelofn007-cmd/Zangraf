import {MAX_ALBUMS_PER_ORDER} from '@/lib/file-limits';
import {productPrice} from '@/lib/pricing';
import {canonicalSelection} from '@/lib/order-rules';
import {parseProduct} from '@/lib/product-validation';
import type {ShippingLine} from '@/lib/shipping';
import {getDatabase} from '@/lib/server/db';
import {isCertified} from '@/lib/server/customer-profile';
import {quoteShipping} from '@/lib/server/shipping';
import {hitLimit} from '@/lib/server/rate-limit';
import {requireCustomer,RequestError,requestError,jsonPrivate,readBody} from '@/lib/server/customer-access';

/**
 * Cotação de frete na etapa de entrega. Os preços vêm do banco, não do navegador.
 * Resposta: {status:'ok',options} | {status:'unavailable'} (a combinar com a equipe) | {status:'error',message}.
 */
export async function POST(request:Request){
 try{
  const session=await requireCustomer(request);
  if(!await isCertified(session.user.id))throw new RequestError('Complete seu cadastro em Minha conta para calcular o frete.',403);
  // Cada cotação nova chama a Frenet: um cliente não pode disparar milhares (gasto e bloqueio da conta Frenet).
  if(await hitLimit('frete:'+session.user.id,600)>30)throw new RequestError('Muitas cotações em pouco tempo. Aguarde alguns minutos e tente de novo.',429);
  const body=await readBody(request);
  const cep=typeof body.cep==='string'?body.cep.replace(/\D/g,''):'';
  if(cep.length!==8)throw new RequestError('O CEP tem 8 números.',400);
  if(!Array.isArray(body.items)||!body.items.length||body.items.length>MAX_ALBUMS_PER_ORDER)throw new RequestError('Confira os itens do pedido.',400);
  const db=getDatabase();const lines:ShippingLine[]=[];
  for(const raw of body.items){
   const item=(raw&&typeof raw==='object'?raw:{}) as Record<string,unknown>;
   if(typeof item.productId!=='string'||!/^[-a-zA-Z0-9]{1,80}$/.test(item.productId)||!Number.isInteger(item.quantity)||Number(item.quantity)<1||Number(item.quantity)>99)throw new RequestError('Confira os itens do pedido.',400);
   const found=await db.query('SELECT data FROM zangraf_products WHERE id=$1 AND active=true',[item.productId]);
   if(!found.rowCount)throw new RequestError('Um produto não está mais disponível.',409);
   const product=parseProduct(found.rows[0].data);
   let configuration;try{configuration=canonicalSelection(product,item.configuration);}catch(error){throw new RequestError((error as Error).message,400);}
   const amountCents=productPrice(product,configuration);
   if(amountCents===null)return jsonPrivate({status:'unavailable'});
   lines.push({product,configuration,quantity:Number(item.quantity),amountCents});
  }
  return jsonPrivate(await quoteShipping(cep,lines));
 }catch(error){return requestError(error);}
}
