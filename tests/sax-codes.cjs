const test=require('node:test'),assert=require('node:assert/strict'),load=require('./load-ts.cjs');
const c=load('src/lib/sax-codes.mjs');
const m=load('src/lib/server/producao/mappers.ts');
const catalog=require('../src/lib/catalogo-real.json');
const product=id=>catalog.find(p=>p.id===id);
const ORDER='3f2a1b4c-0000-4000-8000-00000000abcd';

test('Regra da capa sugerida pela categoria',()=>{
 assert.equal(c.defaultCapaRegra(product('album-24x34-antirrisco')),'cada_5');
 assert.equal(c.defaultCapaRegra(product('album-24x24-1500-gramas')),'faixas_1500');
 assert.equal(c.defaultCapaRegra(product('album-30x30-acrilico')),'unica');
 assert.equal(c.defaultCapaRegra(product('album-24x34-ps')),'unica');
});

test('Anti-Risco: 1 lâmina + uma capa a cada 5 lâminas, tudo em branco',()=>{
 const slots=c.defaultSlots(product('album-24x34-antirrisco'));
 assert.equal(slots.filter(s=>s.parte==='lamina').length,1);
 const capas=slots.filter(s=>s.parte==='capa');
 assert.equal(capas.length,11);
 assert.deepEqual([capas[0].laminasDe,capas[0].laminasAte],[10,14]);
 assert.deepEqual([capas.at(-1).laminasDe,capas.at(-1).laminasAte],[60,64]);
 assert.ok(slots.every(s=>s.codigo===null));
});

test('1500 gramas: duas capas (até 20 e 21 a 40); Acrílico/PS: uma capa',()=>{
 const capas=c.defaultSlots(product('album-30x30-1500-gramas')).filter(s=>s.parte==='capa');
 assert.deepEqual(capas.map(s=>[s.laminasDe,s.laminasAte]),[[1,20],[21,40]]);
 assert.equal(c.defaultSlots(product('album-30x30-acrilico')).filter(s=>s.parte==='capa').length,1);
});

test('Estojo tem 3 códigos e acessório 1',()=>{
 assert.equal(c.defaultSlots(product('estojo-30x30')).length,3);
 assert.ok(c.defaultSlots(product('estojo-30x30')).every(s=>s.parte==='componente'));
 assert.equal(c.defaultSlots({kind:'accessory',options:{}}).length,1);
});

test('Códigos digitados sobrevivem quando a lista padrão é recalculada',()=>{
 const p=product('album-24x34-antirrisco');
 const merged=c.mergeSlots(p,'cada_5',[{parte:'lamina',ordem:1,rotulo:'L',laminasDe:null,laminasAte:null,codigo:500},{parte:'capa',ordem:3,rotulo:'x',laminasDe:20,laminasAte:24,codigo:777}]);
 assert.equal(merged.find(s=>s.parte==='lamina').codigo,500);
 assert.equal(merged.find(s=>s.laminasDe===20).codigo,777);
 assert.equal(c.blankCount(merged),10);
});

test('Validação dos códigos',()=>{
 assert.throws(()=>c.normalizeSlots([{parte:'capa',ordem:1,codigo:'abc'}],'album'),/número válido/);
 assert.throws(()=>c.normalizeSlots([{parte:'componente',ordem:1}],'album'),/lâmina e capa/);
 assert.throws(()=>c.normalizeSlots([{parte:'capa',ordem:1,laminasDe:30,laminasAte:20}],'album'),/invertida/);
 assert.deepEqual(c.normalizeSlots([{parte:'lamina',ordem:1,rotulo:'',codigo:''}],'album')[0].codigo,null);
});

const albumItem=(id,sheets,quantity=1)=>({productId:id,quantity,product:{id,name:id,kind:'album'},configuration:{sheets:`${sheets} lâminas`}});

test('OS: capa escolhida pela faixa de lâminas do Anti-Risco',()=>{
 const p=product('album-24x34-antirrisco');
 const slots=c.defaultSlots(p,'cada_5').map((s,i)=>({...s,codigo:s.parte==='lamina'?3035:4000+i}));
 const body=m.orderToOsBody({id:ORDER,items:[albumItem(p.id,23,2)]},[{siteProductId:p.id,laminaCodigo:3035,capaCodigo:null,estojoCodigo:null,tipo:'album',slots}],10);
 const capa20=slots.find(s=>s.laminasDe===20).codigo;
 assert.deepEqual(body.produtos,[{codigo:3035,quantidade:46},{codigo:capa20,quantidade:2}]);
});

test('OS: 1500 g com 25 lâminas usa a capa de 21 a 40',()=>{
 const p=product('album-30x30-1500-gramas');
 const slots=c.defaultSlots(p,'faixas_1500').map(s=>({...s,codigo:s.parte==='lamina'?1:s.laminasDe===1?20:40}));
 const body=m.orderToOsBody({id:ORDER,items:[albumItem(p.id,25)]},[{siteProductId:p.id,laminaCodigo:1,capaCodigo:null,estojoCodigo:null,tipo:'album',slots}],10);
 assert.deepEqual(body.produtos,[{codigo:1,quantidade:25},{codigo:40,quantidade:1}]);
});

test('OS: estojo manda os 3 códigos por unidade',()=>{
 const slots=c.defaultSlots(product('estojo-30x30')).map((s,i)=>({...s,codigo:900+i}));
 const body=m.orderToOsBody({id:ORDER,items:[{productId:'estojo-30x30',quantity:2,product:{id:'estojo-30x30',name:'Estojo',kind:'case'}}]},[{siteProductId:'estojo-30x30',laminaCodigo:null,capaCodigo:null,estojoCodigo:null,tipo:'estojo',slots}],10);
 assert.deepEqual(body.produtos,[{codigo:900,quantidade:2},{codigo:901,quantidade:2},{codigo:902,quantidade:2}]);
});

test('OS não sai com código em branco e diz qual falta',()=>{
 const p=product('album-24x34-antirrisco');
 const slots=c.defaultSlots(p,'cada_5').map(s=>s.parte==='lamina'?{...s,codigo:3035}:s);
 assert.throws(()=>m.orderToOsBody({id:ORDER,items:[albumItem(p.id,30)]},[{siteProductId:p.id,laminaCodigo:3035,capaCodigo:null,estojoCodigo:null,tipo:'album',slots}],10),/Faltam códigos do SAX.*30 lâminas/);
});
