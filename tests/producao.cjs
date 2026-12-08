const test=require('node:test'),assert=require('node:assert/strict'),load=require('./load-ts.cjs');
const m=load('src/lib/server/producao/mappers.ts');
const {parseProducaoConfig,describeConfig,producaoErrorMessage}=load('src/lib/server/producao/config.ts');

const pf={user_id:'u1',kind:'F',document:'123.456.789-09',name:'Ana Souza',email:'ana@exemplo.com',phone:'(11) 99999-0000',cep:'01310100',street:'Av. Paulista',number:'1000',complement:'Sala 2',district:'Bela Vista',city:'São Paulo',state:'sp',certified_at:'2026-11-01T00:00:00Z'};

test('Pessoa física certificada vira POST /cliente com todos os dados e tipo F',()=>{
 assert.deepEqual(m.profileToClienteBody(pf),{cnpj:'123.456.789-09',tipo:'F',nome:'Ana Souza',email:'ana@exemplo.com',telefone:'(11) 99999-0000',endereco:'Av. Paulista',numero:'1000',complemento:'Sala 2',bairro:'Bela Vista',cidade:'São Paulo',estado:'SP',cep:'01310-100'});
 assert.equal('complemento' in m.profileToClienteBody({...pf,complement:''}),false);
});
test('Pessoa jurídica manda só o CNPJ formatado',()=>{
 assert.deepEqual(m.profileToClienteBody({...pf,kind:'J',document:'12345678000190'}),{cnpj:'12.345.678/0001-90'});
});
test('Cadastro sem certificado ou incompleto não é enviado',()=>{
 assert.throws(()=>m.profileToClienteBody({...pf,certified_at:null}),/certificado/);
 assert.throws(()=>m.profileToClienteBody({...pf,phone:'',city:' '}),e=>e.missing.includes('telefone')&&e.missing.includes('cidade'));
 assert.throws(()=>m.profileToClienteBody({...pf,document:'123'}),/CPF/);
 assert.throws(()=>m.profileToClienteBody({...pf,kind:'J',document:'123'}),/CNPJ/);
 assert.deepEqual(m.profileToClienteBody({...pf,kind:'J',document:'12ABC34501DE35'}),{cnpj:'12.ABC.345/01DE-35'});
 assert.throws(()=>m.profileToClienteBody({...pf,document:'1234567890A'}),/CPF/);
});
test('Documento mascarado nas listas',()=>{
 assert.equal(m.maskDocument('12345678909'),'***.456.789-**');
 assert.equal(m.maskDocument('12.345.678/0001-90'),'**.345.678/0001-**');
 assert.equal(m.maskDocument(null),'');
 assert.equal(m.maskDocument('12ABC34501DE35'),'**.ABC.345/01DE-**');
 assert.deepEqual(m.documentSearchTerms('12abc34501de35'),['12.ABC.345/01DE-35','12ABC34501DE35']);
 const sax=[{codigo:1,cpf_cnpj:'12.ABC.345/01DE-35',ativo:true},{codigo:2,cpf_cnpj:'12.345.678/0001-90',ativo:true}];
 assert.equal(m.pickSaxCustomer(sax,'12ABC34501DE35')?.codigo,1);
});

const orderId='8f2c1e0a-5b7d-4c1e-9a3f-2d6b8e4f1a90';
const maps=[
 {siteProductId:'album-30x30-antirrisco',laminaCodigo:3035,capaCodigo:3040,estojoCodigo:null},
 {siteProductId:'album-30x30-antirrisco@500 g',laminaCodigo:3036,capaCodigo:3040,estojoCodigo:null},
 {siteProductId:'estojo-30x30',laminaCodigo:3100,capaCodigo:null,estojoCodigo:null},
 {siteProductId:'album-24x24-ps',laminaCodigo:2000,capaCodigo:2001,estojoCodigo:2002,laminaQuantidade:'por_album'},
];
test('Pedido vira OS: lâminas × álbuns, capa por álbum, códigos somados e chave = id do pedido',()=>{
 const body=m.orderToOsBody({id:orderId,notes:'Entregar  à tarde',items:[
  {productId:'album-30x30-antirrisco',quantity:2,product:{name:'Anti-Risco 30',kind:'album'},configuration:{sheets:'15 lâminas',stock:'800 g',cover:'Anti-Risco'}},
  {productId:'album-30x30-antirrisco',quantity:1,product:{name:'Anti-Risco 30',kind:'album'},configuration:{sheets:'10 lâminas'},productionModel:{sheets:20,stock:'500 g'}},
  {productId:'estojo-30x30',quantity:3,product:{name:'Estojo',kind:'case'}},
 ]},maps,4608);
 assert.equal(body.cliente,4608);
 assert.equal(body.chave_integracao,orderId);
 assert.equal(body.contrato,'SITE-8F2C1E0A');
 assert.deepEqual(body.produtos,[{codigo:3035,quantidade:30},{codigo:3040,quantidade:3},{codigo:3036,quantidade:20},{codigo:3100,quantidade:3}]);
 assert.match(body.observacoes,/Obs\. do cliente: Entregar à tarde/);
 assert.ok(body.observacoes.length<=1000);
});
test('Modo por álbum e estojo opcional do mapa',()=>{
 const body=m.orderToOsBody({id:orderId,items:[{productId:'album-24x24-ps',quantity:2,product:{kind:'album'},configuration:{sheets:'20 lâminas'}}]},maps,1);
 assert.deepEqual(body.produtos,[{codigo:2000,quantidade:2},{codigo:2001,quantidade:2},{codigo:2002,quantidade:2}]);
});
test('Sem mapa, sem cliente ou sem lâminas: erro claro',()=>{
 assert.throws(()=>m.orderToOsBody({id:orderId,items:[{productId:'x',product:{name:'Produto X'}}]},maps,1),/Produto X/);
 assert.throws(()=>m.orderToOsBody({id:orderId,items:[{productId:'estojo-30x30'}]},maps,0),/cliente/);
 assert.throws(()=>m.orderToOsBody({id:orderId,items:[{productId:'album-30x30-antirrisco',product:{kind:'album'}}]},maps,1),/lâminas/);
 assert.throws(()=>m.orderToOsBody({id:'nope',items:[{productId:'estojo-30x30'}]},maps,1),/inválido/);
});

const sax=(w,h,b=3)=>({unidade:'mm',largura:w,altura:h,sangria:{superior:b,inferior:b,esquerda:b,direita:b},largura_total:w+2*b,altura_total:h+2*b,px_300dpi:{largura:0,altura:0,largura_total:0,altura_total:0}});
test('Conferência de medidas: igual, invertida, diferente, sangria e sem dimensão',()=>{
 assert.equal(m.compareDimensions({widthMm:600,heightMm:300,bleedMm:3},sax(600,300)).ok,true);
 assert.equal(m.compareDimensions({widthMm:600,heightMm:300,bleedMm:3},sax(600.8,300)).ok,true);
 assert.match(m.compareDimensions({widthMm:300,heightMm:600,bleedMm:3},sax(600,300)).issues[0],/invertida/);
 assert.match(m.compareDimensions({widthMm:300,heightMm:300,bleedMm:3},sax(306,306)).issues[0],/final diferente/);
 assert.match(m.compareDimensions({widthMm:600,heightMm:300,bleedMm:3},sax(600,300,0)).issues[0],/Sangria/);
 // SAX sem sangria separada: a medida dele já é a do arquivo inteiro.
 assert.equal(m.compareDimensions({widthMm:480,heightMm:300,bleedMm:3},sax(486,306,0)).ok,true);
 assert.equal(m.compareDimensions({widthMm:480,heightMm:300,bleedMm:3},sax(490,306,0)).ok,false);
 assert.equal(m.compareDimensions({widthMm:1,heightMm:1,bleedMm:0},null).ok,false);
});
test('Medidas do site: lâmina aberta dobra a largura; capa aceita qualquer lombada',()=>{
 const spec=(w,h,b)=>({widthMm:w,heightMm:h,bleedMm:b});
 const model={insideMode:'spread',coverMode:'wrap',variants:[{sheets:10,page:spec(300,300,3),front:spec(671,355,0)},{sheets:15,page:spec(300,300,3),front:spec(676,355,0)}]};
 assert.deepEqual(m.siteLaminaSpecs(model),[spec(600,300,3)]);
 assert.equal(m.siteCapaSpecs(model).length,2);
 assert.equal(m.checkAgainstAny(m.siteCapaSpecs(model),sax(676,355,0)).ok,true);
 assert.equal(m.checkAgainstAny([],sax(1,1)).ok,false);
 assert.deepEqual(m.siteCapaSpecs({...model,coverMode:'none'}),[]);
});

test('Esqueleto da diagramação usa SHA-256 das fotos e a capa do item',()=>{
 const h='a'.repeat(64);
 const body=m.projectToDiagramacao({project:{name:'Ana & Pedro',spreads:[{layout:'dupla',slots:[{photoId:'p1',x:50,y:40},{photoId:null,x:50,y:50}]}],cover:{photo:{photoId:'p1',x:50,y:50}}},rectangles:()=>[{x:0,y:0,w:.5,h:1},{x:.5,y:0,w:.5,h:1}],photoHashes:{p1:h.toUpperCase()},capaItemId:951,pasta:'Ana Beatriz',modelo:{lamina:{widthMm:600,heightMm:300,bleedMm:3},insideMode:'spread'}});
 assert.equal(body.projeto.versao,2);
 assert.deepEqual(body.projeto.medidas,{capa:{tipo:'P',id:951}});
 assert.deepEqual(body.projeto.fotos,[{codigo:h,arquivo:h+'.jpg'}]);
 assert.equal(body.projeto.paginas[0].quadros[1].foto,null);
 assert.equal(body.aprovacao,'manual');
 assert.throws(()=>m.projectToDiagramacao({project:{name:'x',spreads:[{layout:'inteira',slots:[{photoId:'p2',x:0,y:0}]}]},rectangles:()=>[{x:0,y:0,w:1,h:1}],photoHashes:{},capaItemId:1,pasta:'A',modelo:{lamina:{widthMm:1,heightMm:1,bleedMm:0}}}),/SHA-256/);
 assert.throws(()=>m.projectToDiagramacao({project:{name:'x',spreads:[]},rectangles:()=>[],photoHashes:{},capaItemId:1,pasta:'../x',modelo:{lamina:{widthMm:1,heightMm:1,bleedMm:0}}}),/pasta/);
});

test('Webhook: valida o corpo e extrai o número da OS',()=>{
 assert.deepEqual(m.parseWebhookPayload({pedido_id:42,cliente_id:7,nome_cliente:'X',situacao:'Em Producao',localizador:'AA1BR',os:'126800'}),{pedido_id:42,cliente_id:7,nome_cliente:'X',situacao:'Em Producao',localizador:'AA1BR',os:'126800'});
 assert.equal(m.parseWebhookPayload({situacao:'x'}),null);
 assert.equal(m.parseWebhookPayload([]),null);
 assert.equal(m.osNumber('126800'),126800);
 assert.equal(m.osNumber(126800),126800);
 assert.equal(m.osNumber('OS-2024-001'),null);
 assert.equal(m.osNumber(null),null);
});

test('Configuração: desligada sem URL/credencial; token tem prioridade; nunca expõe segredos',()=>{
 assert.equal(parseProducaoConfig({}),null);
 assert.equal(parseProducaoConfig({PRODUCAO_API_URL:'http://producao.exemplo:1500'}),null);
 assert.equal(parseProducaoConfig({PRODUCAO_API_URL:'ftp://x',PRODUCAO_API_TOKEN:'zgf_1'}),null);
 const t=parseProducaoConfig({PRODUCAO_API_URL:'http://producao.exemplo:1500/',PRODUCAO_API_TOKEN:'zgf_abc',PRODUCAO_API_EMAIL:'a@b.c',PRODUCAO_API_SENHA:'s'});
 assert.equal(t.baseUrl,'http://producao.exemplo:1500');assert.equal(t.auth.mode,'token');assert.equal(t.secure,false);
 const l=parseProducaoConfig({PRODUCAO_API_URL:'https://api.exemplo/v1',PRODUCAO_API_EMAIL:'a@b.c',PRODUCAO_API_SENHA:'segredo'});
 assert.equal(l.auth.mode,'login');assert.equal(l.secure,true);assert.equal(l.baseUrl,'https://api.exemplo/v1');
 const d=JSON.stringify(describeConfig(t))+JSON.stringify(describeConfig(l));
 assert.ok(!d.includes('zgf_abc')&&!d.includes('segredo'));
 assert.equal(describeConfig(null).configured,false);
});
test('Mensagens de erro da produção em português',()=>{
 assert.equal(producaoErrorMessage(404,{erro:'Cliente não encontrado'}),'Cliente não encontrado');
 assert.match(producaoErrorMessage(422,null),/inativo/);
 assert.match(producaoErrorMessage(500,'x'),/erro interno/);
});

test('Cliente no SAX: CPF com pontos, nunca a pessoa errada',()=>{
 const cpf='12345678909',c=(codigo,over={})=>({codigo,nome:'FULANO DE TAL',cpf_cnpj:'123.456.789-09',ativo:true,bloqueado:false,...over});
 assert.deepEqual(m.documentSearchTerms(cpf),['123.456.789-09',cpf]);
 assert.equal(m.documentSearchTerms('12345678000190')[0],'12.345.678/0001-90');
 assert.equal(m.pickSaxCustomer([c(1,{cpf_cnpj:'999.999.999-99'}),c(2)],cpf).codigo,2);
 assert.equal(m.pickSaxCustomer([c(1,{ativo:false}),c(2)],cpf).codigo,2);
 // Mesmo nome com outro documento, ou sem documento e sem e-mail confirmado, não vale.
 assert.equal(m.pickSaxCustomer([c(1,{cpf_cnpj:'999.999.999-99'})],cpf,'Fulano de Tal'),null);
 assert.equal(m.pickSaxCustomer([c(1,{cpf_cnpj:null})],cpf),null);
 assert.equal(m.pickSaxCustomer([c(1,{cpf_cnpj:null})],cpf,'Fulano  de Tál').codigo,1);
 assert.equal(m.pickSaxCustomer([c(1,{cpf_cnpj:null}),c(2,{cpf_cnpj:''})],cpf,'Fulano de Tal'),null);
});
