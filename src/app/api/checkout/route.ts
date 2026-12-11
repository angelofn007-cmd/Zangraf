import {MAX_ALBUMS_PER_ORDER,MAX_FILES_PER_ORDER,MAX_ORDERS_PER_HOUR} from '@/lib/file-limits';
import {storageConfigured} from '@/lib/server/storage';
import {isPersonalizable,usesDiagrammer,usesSinglePhoto} from '@/lib/products';
import {productPrice} from '@/lib/pricing';
import {parsePrintModel,snapshotModel} from '@/lib/diagrammer-models';
import {singlePhotoModel,type LayoutProject} from '@/lib/layout-projects';
import {randomUUID,createHash} from 'node:crypto';
import {getDatabase} from '@/lib/server/db';
import {requireCustomer,RequestError,requestError,jsonPrivate,readBody} from '@/lib/server/customer-access';
import {parseProduct} from '@/lib/product-validation';
import {isCertified} from '@/lib/server/customer-profile';
import {isValidUf} from '@/lib/customer-document';
import {canonicalSelection,expectedPrintFiles} from '@/lib/order-rules';
import {recordOrderEvent} from '@/lib/server/order-events';
import {personalizedNoticeError} from '@/lib/personalized-notice';
import {recordLayoutApproval,recordOrderAcceptance} from '@/lib/server/acceptances';
import {quoteShipping} from '@/lib/server/shipping';
import {shippingSummary,type ShippingOption} from '@/lib/shipping';
const PAYMENT_LABELS:Record<string,string>={pix:'Pix',card:'Cartão de crédito',debit:'Cartão de débito'};
type Delivery={name:string;cep:string;address:string;number:string;complement?:string;district?:string;city:string;state?:string;notes:string};
/** Endereço de entrega informado na página de pagamento (opcional para pedidos antigos). */
function parseDelivery(value:unknown):Delivery|undefined{
 if(value===undefined)return undefined;
 if(!value||typeof value!=='object')throw new RequestError('Confira os dados de entrega.',400);
 const d=value as Record<string,unknown>;
 const text=(v:unknown,min:number,max:number)=>typeof v==='string'&&v.trim().length>=min&&v.trim().length<=max?v.trim():null;
 const name=text(d.name,3,100),address=text(d.address,4,160),number=text(d.number,0,20),city=text(d.city,2,80),notes=text(d.notes??'',0,300);
 const cep=typeof d.cep==='string'?d.cep.replace(/\D/g,''):'';
 if(!name||!address||number===null||!city||notes===null||cep.length!==8)throw new RequestError('Confira os dados de entrega: nome, CEP, endereço e cidade.',400);
 // Bairro, complemento e estado chegaram depois; pedidos antigos sem eles continuam válidos.
 const complement=text(d.complement??'',0,80),district=text(d.district??'',0,80);
 const state=typeof d.state==='string'&&d.state?d.state.toUpperCase():'';
 if(complement===null||district===null||(state&&!isValidUf(state)))throw new RequestError('Confira os dados de entrega: complemento, bairro e estado.',400);
 return {name,cep,address,number,...(complement?{complement}:{}),...(district?{district}:{}),city,...(state?{state}:{}),notes};
}
/** Frete escolhido na entrega: só o código e o preço que o cliente viu; o servidor cota de novo e confere. */
function parseShippingChoice(value:unknown):{code:string;priceCents:number}|undefined{
 if(value===undefined)return undefined;
 const v=(value&&typeof value==='object'?value:{}) as Record<string,unknown>;
 if(typeof v.code!=='string'||!/^[-\w.]{1,40}$/.test(v.code)||!Number.isSafeInteger(v.priceCents)||Number(v.priceCents)<0)throw new RequestError('Escolha o frete de novo na etapa de entrega.',400);
 return {code:v.code,priceCents:Number(v.priceCents)};
}
function deliveryText(delivery:Delivery|undefined,payment:string|undefined,shipping?:ShippingOption){
 if(!delivery)return 'Entrega e eventual frete a combinar com a equipe';
 const cep=delivery.cep.replace(/^(\d{5})(\d{3})$/,'$1-$2');
 return [delivery.name,`${delivery.address}${delivery.number?', '+delivery.number:''}${delivery.complement?' - '+delivery.complement:''}`,delivery.district,delivery.state?`${delivery.city}/${delivery.state}`:delivery.city,`CEP ${cep}`,delivery.notes,shipping?`Frete: ${shippingSummary(shipping)}`:'Frete a confirmar',payment?`Pagamento: ${PAYMENT_LABELS[payment]}`:''].filter(Boolean).join(' · ');
}
export async function POST(request:Request){
 try{
  const session=await requireCustomer(request);
  // Frete e pagamento só com o cadastro completo ("login com certificado").
  if(!await isCertified(session.user.id))throw new RequestError('Complete seu cadastro (CPF ou CNPJ e endereço) em Minha conta para calcular o frete e finalizar o pedido.',403);
  const body=await readBody(request);
  if(typeof body.requestKey!=='string'||!/^[-a-zA-Z0-9]{16,80}$/.test(body.requestKey)||!Array.isArray(body.items)||!body.items.length||body.items.length>MAX_ALBUMS_PER_ORDER)throw new RequestError('Confira os itens do pedido.',400);
  if(typeof body.phone!=='string'||!/^\+?[\d ()-]{10,22}$/.test(body.phone))throw new RequestError('Informe um telefone válido para combinar a entrega.',400);
  if(typeof body.notes!=='string'||body.notes.length>1000)throw new RequestError('Observações inválidas.',400);
  // A trava da tela também vale aqui: pedido com item personalizável exige a caixa marcada.
  const noticeError=personalizedNoticeError(body.personalizedNotice);
  if(body.layoutApproved!==true)throw new RequestError('Confirme que revisou os álbuns e os dados do pedido.',400);
  const delivery=parseDelivery(body.delivery);
  if(body.paymentMethod!==undefined&&!(typeof body.paymentMethod==='string'&&body.paymentMethod in PAYMENT_LABELS))throw new RequestError('Escolha uma forma de pagamento válida.',400);
  const paymentMethod=body.paymentMethod as string|undefined;
  const shippingChoice=parseShippingChoice(body.shipping);
  if(shippingChoice&&!delivery)throw new RequestError('Informe o endereço de entrega.',400);
  // Pedidos sem entrega/pagamento mantêm a mesma assinatura de antes.
  const fingerprint=createHash('sha256').update(JSON.stringify({items:body.items,phone:body.phone,notes:body.notes,...(delivery?{delivery}:{}),...(paymentMethod?{paymentMethod}:{}),...(shippingChoice?{shipping:shippingChoice}:{})})).digest('hex');
  const client=await getDatabase().connect();
  try{
   await client.query('BEGIN');await client.query("SELECT GET_LOCK(CONCAT('zangraf-order:',$1),10)",[session.user.id]);
   const existing=await client.query('SELECT id,status,shipping_address,items FROM zangraf_orders WHERE user_id=$1 AND request_key=$2',[session.user.id,body.requestKey]);
   if(existing.rowCount){if(existing.rows[0].shipping_address?.requestFingerprint!==fingerprint)throw new RequestError('Este pedido foi alterado. Volte à revisão para iniciar um novo envio.',409);if(existing.rows[0].status==='draft'&&existing.rows[0].items.some((item:{product?:Parameters<typeof isPersonalizable>[0]})=>item.product&&isPersonalizable(item.product))){if(noticeError)throw new RequestError(noticeError,400);await recordOrderAcceptance(client,existing.rows[0].id,session.user.id);}const files=await client.query('SELECT id,item_key,filename,pathname,verified,uploaded,width_px,height_px,dpi FROM zangraf_order_files WHERE order_id=$1 ORDER BY item_key,filename',[existing.rows[0].id]);await client.query('COMMIT');return jsonPrivate({orderId:existing.rows[0].id,status:existing.rows[0].status,files:files.rows});}
   const recent=await client.query("SELECT count(*) AS count FROM zangraf_orders WHERE user_id=$1 AND created_at>now()-INTERVAL 1 HOUR",[session.user.id]);
   if(recent.rows[0].count>=MAX_ORDERS_PER_HOUR)throw new RequestError('Você já enviou vários pedidos. Aguarde um pouco para enviar outro.',429);
   const items=[];const files=[];let subtotal=0;const itemKeys=new Set();
   for(const raw of body.items){
    if(!raw||typeof raw!=='object')throw new RequestError('Item inválido.',400);const item=raw as Record<string,unknown>;
    if(typeof item.id!=='string'||!/^[-a-zA-Z0-9]{1,80}$/.test(item.id)||itemKeys.has(item.id)||typeof item.productId!=='string'||!Number.isInteger(item.quantity)||Number(item.quantity)<1||Number(item.quantity)>99)throw new RequestError('Quantidade ou identificação de item inválida.',400);
    itemKeys.add(item.id);const found=await client.query('SELECT data FROM zangraf_products WHERE id=$1 AND active=true',[item.productId]);
    if(!found.rowCount)throw new RequestError('Um produto não está mais disponível.',409);const product=parseProduct(found.rows[0].data);

    const album=usesDiagrammer(product),single=usesSinglePhoto(product);
    if(album&&(typeof item.layoutProjectId!=='string'||!/^[-a-zA-Z0-9]{1,80}$/.test(item.layoutProjectId)||typeof item.layoutUpdatedAt!=='string'||!Number.isFinite(Date.parse(String(item.layoutUpdatedAt)))))throw new RequestError('Salve a personalização do álbum antes de enviar.',400);
    let configuration;try{configuration=canonicalSelection(product,item.configuration);}catch(error){throw new RequestError((error as Error).message,400);}
    const unitPrice=productPrice(product,configuration);
    if(unitPrice===null)throw new RequestError('A equipe precisa publicar o preço desta combinação para liberar a venda.',409);
    if(item.priceCents!==unitPrice)throw new RequestError('O preço foi atualizado. Configure novamente o produto para conferir o valor.',409);
    let productionModel:LayoutProject['productionModel'];
    // Foto única: o modelo vem só da medida do produto (nunca do navegador).
    const singleSize=single?product.printSizes?.find(size=>size.label===configuration.size):undefined;
    if(single&&!singleSize)throw new RequestError('Este produto ainda não tem a medida de impressão cadastrada.',409);
    if(singleSize)productionModel=singlePhotoModel(product,singleSize);
    else if(album&&item.printModel){
     const ref=item.printModel as Record<string,unknown>;
     if(typeof ref.id!=='string'||!/^[-a-zA-Z0-9]{1,80}$/.test(ref.id)||typeof ref.variantId!=='string'||typeof ref.version!=='string')throw new RequestError('Modelo de impressão inválido.',400);
     const saved=await client.query('SELECT data FROM zangraf_settings WHERE `key`=$1',['diagrammer-model:'+ref.id]);
     if(!saved.rowCount)throw new RequestError('O modelo de impressão foi removido. Configure novamente o álbum no produto para usar as medidas atuais.',409);
     const model=parsePrintModel(saved.rows[0].data),variant=model.variants.find(v=>v.id===ref.variantId);
     if(!variant||model.productId!==product.id||model.sizeLabel!==configuration.size||model.version!==ref.version||variant.sheets!==Number.parseInt(configuration.sheets,10)||(configuration.stock&&variant.stock!==configuration.stock))throw new RequestError('As medidas oficiais mudaram. Reaplique o modelo no diagramador e revise a arte.',409);
     productionModel=snapshotModel(model,variant);
    }
    if(album&&!single&&!productionModel){const official=await client.query("SELECT `key` FROM zangraf_settings WHERE `key` LIKE 'diagrammer-model:%' AND data->>'$.productId'=$1 AND data->>'$.sizeLabel'=$2 LIMIT 1",[product.id,configuration.size]);if(official.rowCount||configuration.stock)throw new RequestError('Escolha a gramatura e a quantidade na página do produto antes de diagramar e enviar.',400);}
    let expected;try{expected=expectedPrintFiles(product,configuration,productionModel);}catch(error){throw new RequestError((error as Error).message,400);}
    files.push(...expected.map(f=>({...f,itemKey:item.id as string})));subtotal+=unitPrice*Number(item.quantity);
    items.push({id:item.id,productId:product.id,product,configuration,quantity:item.quantity,amountCents:unitPrice,...(album?{layoutProjectId:item.layoutProjectId,layoutUpdatedAt:item.layoutUpdatedAt,productionModel}:{})});
   }
   const personalized=items.some(item=>isPersonalizable(item.product));
   if(personalized&&noticeError)throw new RequestError(noticeError,400);
   if(!Number.isSafeInteger(subtotal))throw new RequestError('O valor do pedido excede o limite.',400);
   if(files.length>MAX_FILES_PER_ORDER)throw new RequestError(`Envie os álbuns em pedidos separados. Limite de ${MAX_FILES_PER_ORDER} arquivos por pedido.`,400);
   if(files.length&&!storageConfigured())throw new RequestError('O recebimento de arquivos está sendo preparado. Seu álbum continua salvo no navegador.',503);
   // Frete: cota de novo (mesma cotação em cache por 10 min) e confere com o que o cliente escolheu.
   // Sem Frenet configurada ou sem caixa cadastrada, segue como antes: frete a confirmar com a equipe.
   let shipping:ShippingOption|undefined;
   if(delivery){
    const quote=await quoteShipping(delivery.cep,items.map(item=>({product:item.product,configuration:item.configuration,quantity:Number(item.quantity),amountCents:item.amountCents})));
    if(quote.status==='ok'&&quote.options.length){
     if(!shippingChoice)throw new RequestError('Escolha uma opção de frete na etapa de entrega.',409);
     shipping=quote.options.find(option=>option.code===shippingChoice.code);
     if(!shipping)throw new RequestError('Essa opção de frete não está mais disponível. Volte à entrega e escolha de novo.',409);
     if(shipping.priceCents!==shippingChoice.priceCents)throw new RequestError('O valor do frete mudou. Volte à entrega para conferir.',409);
    }else if(shippingChoice)throw new RequestError(quote.status==='error'?quote.message:'O frete deste pedido será combinado com a equipe. Volte à entrega para seguir.',quote.status==='error'?503:409);
   }
   const total=subtotal+(shipping?.priceCents??0);
   if(!Number.isSafeInteger(total))throw new RequestError('O valor do pedido excede o limite.',400);
   const id=randomUUID();await client.query("INSERT INTO zangraf_orders(id,user_id,request_key,status,items,shipping_address,subtotal_cents,shipping_cents,total_cents) VALUES($1,$2,$3,'draft',$4,$5,$6,$7,$8)",[id,session.user.id,body.requestKey,JSON.stringify(items),JSON.stringify({phone:body.phone,notes:body.notes,requestFingerprint:fingerprint,delivery:deliveryText(delivery,paymentMethod,shipping),...(delivery?{address:delivery}:{}),...(paymentMethod?{paymentMethod}:{}),...(shipping?{shipping}:{})}),subtotal,shipping?shipping.priceCents:null,total]);
   await recordOrderEvent(client,{orderId:id,kind:'pedido',status:'draft',source:'cliente',userId:session.user.id,detail:'Pedido criado; enviando os arquivos'});
   for(const file of files){const fileId=randomUUID();await client.query('INSERT INTO zangraf_order_files(id,order_id,item_key,filename,pathname,width_px,height_px,dpi) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',[fileId,id,file.itemKey,file.filename,`orders/${id}/${fileId}.jpg`,file.width,file.height,file.dpi]);}
   if(personalized)await recordOrderAcceptance(client,id,session.user.id);
   const savedPaths=await client.query('SELECT item_key,pathname FROM zangraf_order_files WHERE order_id=$1 ORDER BY item_key,filename',[id]);
   for(const item of items)if(item.layoutProjectId)await recordLayoutApproval(client,{origin:'pedido',userId:session.user.id,orderId:id,projectId:String(item.layoutProjectId),version:String(item.layoutUpdatedAt),approvedBy:session.user.name,reference:{files:savedPaths.rows.filter(f=>f.item_key===item.id).map(f=>f.pathname)}});
   const savedFiles=await client.query('SELECT id,item_key,filename,pathname,verified,uploaded,width_px,height_px,dpi FROM zangraf_order_files WHERE order_id=$1 ORDER BY item_key,filename',[id]);
   await client.query('COMMIT');return jsonPrivate({orderId:id,status:'draft',files:savedFiles.rows},201);
  }catch(error){await client.query('ROLLBACK');throw error;}finally{client.release();}
 }catch(error){return requestError(error);}
}
