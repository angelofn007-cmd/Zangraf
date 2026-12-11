const test=require('node:test'),assert=require('node:assert/strict'),load=require('./load-ts.cjs');
const s=load('src/lib/shipping.ts');
const album={id:'album-24x30-acrilico',name:'Álbum',category:'Acrílico',color:'#000',description:'',kind:'album',options:{sizes:['24 × 30 cm'],sheets:[],covers:[],finishes:[]}};
const estojo={...album,id:'estojo-x',kind:'case'};
const cfg=(sheets='20 lâminas',stock='800 g')=>({size:'24 × 30 cm',sheets,cover:'',finish:'',stock});
const rules=[
 {kind:'album',size:'24 × 30 cm',stock:'800 g',weightKg:0.9,perSheetKg:0.05,heightCm:5,perSheetCm:0.2,widthCm:30,lengthCm:37},
 {kind:'case',weightKg:0.6,heightCm:8,widthCm:32,lengthCm:38},
];

test('Adicional da Zangraf: padrão 20% do frete; valor inválido volta ao padrão',()=>{
 assert.equal(s.parseExtraPercent(undefined),20);assert.equal(s.parseExtraPercent(''),20);
 assert.equal(s.parseExtraPercent('15'),15);assert.equal(s.parseExtraPercent('0'),0);
 assert.equal(s.parseExtraPercent('12,5%'),12.5);assert.equal(s.parseExtraPercent('-1'),20);assert.equal(s.parseExtraPercent('abc'),20);
 assert.equal(s.shippingExtraCents(2148,20),430);assert.equal(s.shippingExtraCents(3890,20),778);
});

test('CEP: só 8 números válidos',()=>{
 assert.equal(s.parseCep('01310-100'),'01310100');assert.equal(s.parseCep('1234'),null);assert.equal(s.parseCep('00000-000'),null);
});

test('Caixa: soma peso e altura por lâmina; sem regra ou outra gramatura fica null',()=>{
 const pkg=s.packageFor(album,cfg('20 lâminas'),rules);
 assert.ok(Math.abs(pkg.weightKg-1.9)<1e-9);assert.ok(Math.abs(pkg.heightCm-9)<1e-9);assert.equal(pkg.widthCm,30);
 assert.equal(s.packageFor(album,cfg('20 lâminas','500 g'),rules),null,'regra é só para 800 g');
 assert.deepEqual(s.packageFor(estojo,cfg('',undefined),rules),{weightKg:0.6,heightCm:8,widthCm:32,lengthCm:38},'estojo não soma lâminas');
 assert.equal(s.packageFor(album,cfg(),[]),null);
 assert.equal(s.packageFor(album,cfg(),[{kind:'album',weightKg:0,heightCm:1,widthCm:1,lengthCm:1}]),null,'peso zero não vale');
});

test('Corpo da Frenet: valor da nota e itens; sem caixa para algum item, não cota',()=>{
 const body=s.buildQuoteBody('16200773','01310100',[{product:album,configuration:cfg(),quantity:2,amountCents:45990},{product:estojo,configuration:cfg('',undefined),quantity:1,amountCents:12000}],rules);
 assert.equal(body.SellerCEP,'16200773');assert.equal(body.RecipientCEP,'01310100');assert.equal(body.RecipientCountry,'BR');
 assert.equal(body.ShipmentInvoiceValue,1039.8);
 assert.deepEqual(body.ShippingItemArray,[{Weight:2.5,Height:9,Width:30,Length:37,Quantity:1,SKU:'album-24x30-acrilico',isFragile:false},{Weight:1.9,Height:9,Width:30,Length:37,Quantity:1,SKU:'album-24x30-acrilico',isFragile:false}],'um álbum leva o estojo (peso somado), o outro vai sem');
 assert.equal(s.buildQuoteBody('16200773','01310100',[{product:{...estojo,kind:'accessory'},configuration:cfg(),quantity:1,amountCents:1}],rules),null);
 assert.equal(s.buildQuoteBody('16200773','01310100',[],rules),null);
});

test('Estojo do mesmo tamanho vai dentro da caixa do álbum; estojo a mais ou de outro tamanho vai separado',()=>{
 const one=s.buildQuoteBody('16200773','01310100',[{product:album,configuration:cfg(),quantity:2,amountCents:45990},{product:estojo,configuration:cfg('',undefined),quantity:1,amountCents:12000}],rules);
 assert.deepEqual(one.ShippingItemArray.map(i=>[i.Weight,i.Quantity]),[[2.5,1],[1.9,1]],'o estojo vai junto com um dos álbuns e soma o peso dele');
 assert.equal(one.ShipmentInvoiceValue,1039.8,'o valor do estojo continua na nota');
 const extra=s.buildQuoteBody('16200773','01310100',[{product:album,configuration:cfg(),quantity:1,amountCents:1},{product:estojo,configuration:cfg('',undefined),quantity:3,amountCents:1}],rules);
 assert.equal(extra.ShippingItemArray[1].Quantity,2,'só um estojo por álbum vai junto');
 const rotated=s.buildQuoteBody('16200773','01310100',[{product:album,configuration:{...cfg(),size:'30 × 24 cm'},quantity:1,amountCents:1},{product:estojo,configuration:cfg('',undefined),quantity:1,amountCents:1}],[{kind:'album',weightKg:1,heightCm:1,widthCm:1,lengthCm:1},...rules]);
 assert.equal(rotated.ShippingItemArray.length,1,'30 × 24 e 24 × 30 são o mesmo tamanho');
 assert.equal(rotated.ShippingItemArray[0].Weight,1.6,'1 kg do álbum + 0,6 kg do estojo');
 const other=s.buildQuoteBody('16200773','01310100',[{product:album,configuration:cfg(),quantity:1,amountCents:1},{product:estojo,configuration:{...cfg('',undefined),size:'30 × 30 cm'},quantity:1,amountCents:1}],rules);
 assert.equal(other.ShippingItemArray.length,2);
});

test('Tabela da Zangraf (10/12): capa do tamanho + lâmina × quantidade, qualquer gramatura; caixa +5 cm de cada lado; estojo 1,5 kg; vidro 17 kg',()=>{
 const {SHIPPING_PACKAGES:t}=load('src/lib/shipping-packages.ts');
 const a=(id,size)=>({...album,id,options:{...album.options,sizes:[size]}});
 const pk=(p,size,sheets='10 lâminas',stock='500 g')=>s.packageFor(p,{size,sheets,cover:'',finish:'',stock},t);
 const near=(x,y,msg)=>assert.ok(Math.abs(x-y)<1e-9,`${msg}: ${x} ≠ ${y}`);
 const table={'22 × 30 cm':[0.6,0.03755,32,40],'24 × 24 cm':[0.65,0.03755,34,34],'24 × 30 cm':[0.6,0.05347,34,40],'24 × 34 cm':[0.65,0.05347,34,44],
  '30 × 22 cm':[0.65,0.04528,40,32],'30 × 30 cm':[0.65,0.08137,40,40],'30 × 40 cm':[0.75,0.08137,40,50],'34 × 24 cm':[0.6,0.06837,44,34]};
 for (const [size,[capa,lamina,w,l]] of Object.entries(table)) {
  const p20=pk(a('album-x',size),size,'20 lâminas','800 g');
  near(p20.weightKg,capa+20*lamina,size);
  assert.deepEqual([p20.widthCm,p20.lengthCm,p20.heightCm],[w,l,15],size);
  assert.deepEqual(pk(a('album-x',size),size,'20 lâminas','500 g'),p20,'500 g ou 800 g: mesmo peso');
  assert.equal(pk({...estojo,id:'estojo'},size,'',undefined).weightKg,1.5,size);
 }
 near(pk(a('album-x','24 × 34 cm'),'24 × 34 cm','20 lâminas').weightKg,1.7194,'exemplo: 24 × 34 com 20 lâminas');
 assert.equal(pk(a('album-30x30-vidro','30 × 30 cm'),'30 × 30 cm','10 lâminas').weightKg,17,'vidro: 17 kg');
 assert.equal(pk(a('album-30x40-vidro','30 × 40 cm'),'30 × 40 cm','60 lâminas').weightKg,17,'vidro: 17 kg com qualquer quantidade');
 assert.ok(pk({...album,id:'bolacha-redonda-10x10',kind:'accessory'},'10 × 10 cm','',undefined));
});

test('Preço da Frenet em texto ou número',()=>{
 assert.equal(s.priceToCents('21.48'),2148);assert.equal(s.priceToCents('21,48'),2148);assert.equal(s.priceToCents(19.07),1907);
 assert.equal(s.priceToCents('1.234,56'),123456);assert.equal(s.priceToCents('1,234.56'),123456);assert.equal(s.priceToCents('30'),3000);
 assert.equal(s.priceToCents('1.234'),null,'ambíguo');assert.equal(s.priceToCents('abc'),null);assert.equal(s.priceToCents(-1),null);assert.equal(s.priceToCents(null),null);
});

test('Resposta da Frenet: ignora erros, soma o adicional e ordena pelo preço',()=>{
 const options=s.parseQuoteResponse({ShippingSevicesArray:[
  {ServiceCode:'04014',ServiceDescription:'SEDEX',Carrier:'Correios',ShippingPrice:'38.90',DeliveryTime:'3',Error:false},
  {ServiceCode:'04510',ServiceDescription:'PAC',Carrier:'Correios',ShippingPrice:'21.48',DeliveryTime:'8',Error:false},
  {ServiceCode:'X',ServiceDescription:'Falhou',Carrier:'Jadlog',ShippingPrice:'0',Error:true,Msg:'CEP inválido'},
  {ServiceCode:'04510',ServiceDescription:'PAC repetido',Carrier:'Correios',ShippingPrice:'1',Error:false},
  {ServiceCode:'bad code!',ShippingPrice:'1'},
 ]},20);
 assert.deepEqual(options.map(o=>[o.code,o.priceCents,o.frenetCents,o.extraCents,o.days]),[['04510',2578,2148,430,8],['04014',4668,3890,778,3]]);
 assert.deepEqual(s.parseQuoteResponse({},20),[]);assert.deepEqual(s.parseQuoteResponse(null,20),[]);
});

test('Textos do frete',()=>{
 assert.equal(s.deliveryTimeLabel(1),'Até 1 dia útil');assert.equal(s.deliveryTimeLabel(5),'Até 5 dias úteis');
 assert.match(s.shippingSummary({service:'PAC',carrier:'Correios',priceCents:2648,days:8}),/^PAC \(Correios\) · R\$\s?26,48 · até 8 dias úteis$/);
});

test('Servidor: sem token fica "a confirmar"; cotação em cache por 10 minutos; falha da Frenet não quebra',async()=>{
 const sv=load('src/lib/server/shipping.ts');
 const lines=[{product:album,configuration:cfg(),quantity:1,amountCents:45990}];
 const env={FRENET_TOKEN:'tok',FRENET_CEP_ORIGEM:'16200-773'};
 assert.deepEqual(await sv.quoteShipping('01310100',lines,{env:{},rules}),{status:'unavailable'});
 assert.deepEqual(await sv.quoteShipping('01310100',lines,{env,rules:[]}),{status:'unavailable'});
 assert.equal((await sv.quoteShipping('123',lines,{env,rules})).status,'error');
 let calls=0,sent;
 const fetcher=async(url,init)=>{calls++;sent={url,init};return new Response(JSON.stringify({ShippingSevicesArray:[{ServiceCode:'04510',ServiceDescription:'PAC',Carrier:'Correios',ShippingPrice:'21.48',DeliveryTime:'8',Error:false}]}),{status:200});};
 const a=await sv.quoteShipping('01310-100',lines,{env,rules,fetcher,now:1000});
 assert.deepEqual(a.options.map(o=>[o.code,o.priceCents]),[['04510',2578],['retirada',0]],'retirada na Zangraf entra por último, sem custo');
 assert.equal(sent.url,'https://api.frenet.com.br/shipping/quote');assert.equal(sent.init.headers.token,'tok');assert.equal(JSON.parse(sent.init.body).SellerCEP,'16200773');
 await sv.quoteShipping('01310100',lines,{env,rules,fetcher,now:1000+9*60*1000});assert.equal(calls,1,'mesma cotação vem do cache');
 await sv.quoteShipping('01310100',lines,{env,rules,fetcher,now:1000+11*60*1000});assert.equal(calls,2,'depois de 10 min cota de novo');
 const extra=await sv.quoteShipping('01310100',lines,{env:{...env,FRETE_ADICIONAL_PERCENTUAL:'50'},rules,fetcher,now:1000});
 assert.deepEqual(extra.options.map(o=>o.priceCents),[3222,0],'adicional diferente não usa o cache antigo; a retirada continua grátis');
 const none=await sv.quoteShipping('01310102',lines,{env,rules,fetcher:async()=>new Response(JSON.stringify({ShippingSevicesArray:[]}),{status:200})});
 assert.deepEqual(none.options,[],'sem transportadora, o frete segue a combinar (sem só a retirada)');
 assert.match(s.shippingSummary(s.PICKUP_OPTION),/^Retirar na Zangraf · sem custo · pronto em até 20 dias úteis/);
 assert.equal(s.parseQuoteResponse({ShippingSevicesArray:[{ServiceCode:'retirada',ServiceDescription:'x',Carrier:'y',ShippingPrice:'1',Error:false}]},0).length,0,'a Frenet não pode se passar pela retirada');
 const down=await sv.quoteShipping('20000000',lines,{env,rules,fetcher:async()=>new Response('x',{status:401})});
 assert.equal(down.status,'error');assert.ok(!JSON.stringify(down).includes('tok'));
 const boom=await sv.quoteShipping('20000001',lines,{env,rules,fetcher:async()=>{throw new Error('rede');}});
 assert.equal(boom.status,'error');
});

test('Previsão de chegada: dias úteis, pula fim de semana e feriado fixo',()=>{
 const sexta=new Date(2026,0,9);// sexta, 9/1/2026
 assert.equal(s.addBusinessDays(sexta,1).getDate(),12,'sexta + 1 útil = segunda');
 assert.equal(s.addBusinessDays(new Date(2026,11,24),1).getDate(),28,'pula o Natal e o fim de semana');
 assert.equal(s.addBusinessDays(sexta,0).getDate(),9);
 const pickup=s.arrivalDate({code:'retirada',days:null},sexta),sedex=s.arrivalDate({code:'04014',days:3},sexta);
 assert.equal(sedex-s.addBusinessDays(sexta,s.PRODUCTION_DAYS+3),0);
 assert.equal(pickup-s.addBusinessDays(sexta,s.PRODUCTION_DAYS),0);
 assert.equal(s.arrivalDate({code:'x',days:null},sexta),null);
});

test('Endereço pelo CEP: Frenet, ViaCEP e CEP inexistente',()=>{
 assert.deepEqual(s.parseCepAddress({CEP:'86770000',UF:'pr',City:'Santa Fé',District:'Centro',Street:''}),{street:'',district:'Centro',city:'Santa Fé',state:'PR'});
 assert.deepEqual(s.parseCepAddress({logradouro:'Av. Paulista',bairro:'Bela Vista',localidade:'São Paulo',uf:'SP'}),{street:'Av. Paulista',district:'Bela Vista',city:'São Paulo',state:'SP'});
 assert.equal(s.parseCepAddress({erro:'true'}),null);assert.equal(s.parseCepAddress({erro:true}),null);assert.equal(s.parseCepAddress(null),null);
});
