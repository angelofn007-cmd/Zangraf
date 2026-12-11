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

test('Anti-Risco: 4 lâminas + uma capa a cada 5 lâminas para cada gramatura, tudo em branco',()=>{
 const slots=c.defaultSlots(product('album-24x34-antirrisco'));
 const laminas=slots.filter(s=>s.parte==='lamina');
 assert.deepEqual(laminas.map(s=>s.gramatura+' '+s.acabamento),['500 g Fosco','500 g Brilho','800 g Fosco','800 g Brilho']);
 const capas=slots.filter(s=>s.parte==='capa');
 assert.equal(capas.length,22);
 assert.deepEqual([capas[0].laminasDe,capas[0].laminasAte,capas[0].gramatura],[10,14,'500 g']);
 assert.deepEqual([capas.at(-1).laminasDe,capas.at(-1).laminasAte,capas.at(-1).gramatura],[60,64,'800 g']);
 assert.ok(slots.every(s=>s.codigo===null));
});

test('1500 gramas: duas capas (até 20 e 21 a 40); Acrílico/PS: uma capa',()=>{
 const capas=c.defaultSlots(product('album-30x30-1500-gramas')).filter(s=>s.parte==='capa');
 assert.deepEqual(capas.map(s=>[s.laminasDe,s.laminasAte]),[[1,20],[21,40]]);
 assert.equal(c.defaultSlots(product('album-30x30-acrilico')).filter(s=>s.parte==='capa').length,1);
});

const estojoAvulso={id:'estojo-avulso-30x30',kind:'case',options:{sizes:['30 × 30 cm']}};

test('Estojo tem 3 códigos e acessório 1',()=>{
 assert.equal(c.defaultSlots(estojoAvulso).length,3);
 assert.ok(c.defaultSlots(estojoAvulso).every(s=>s.parte==='componente'));
 assert.equal(c.defaultSlots({kind:'accessory',options:{}}).length,1);
});

test('Códigos digitados sobrevivem quando a lista padrão é recalculada',()=>{
 const p=product('album-24x34-antirrisco');
 const merged=c.mergeSlots(p,'cada_5',[
  {parte:'lamina',ordem:3,rotulo:'L',laminasDe:null,laminasAte:null,gramatura:'800 g',acabamento:'Fosco',codigo:2561},
  {parte:'capa',ordem:3,rotulo:'x',laminasDe:20,laminasAte:24,gramatura:'800 g',codigo:3206},
  {parte:'lamina',ordem:1,rotulo:'antigo',laminasDe:null,laminasAte:null,codigo:999}]);
 assert.equal(merged.find(s=>s.parte==='lamina'&&s.gramatura==='800 g'&&s.acabamento==='Fosco').codigo,2561);
 assert.equal(merged.find(s=>s.laminasDe===20&&s.gramatura==='800 g').codigo,3206);
 assert.equal(merged.find(s=>s.laminasDe===20&&s.gramatura==='500 g').codigo,null,'gramatura diferente não herda');
 assert.ok(!merged.some(s=>s.codigo===999),'código antigo de lâmina única não vai para uma combinação');
 assert.equal(c.blankCount(merged),24);
});

test('Validação dos códigos',()=>{
 assert.throws(()=>c.normalizeSlots([{parte:'capa',ordem:1,codigo:'abc'}],'album'),/número válido/);
 assert.throws(()=>c.normalizeSlots([{parte:'componente',ordem:1}],'album'),/lâmina e capa/);
 assert.throws(()=>c.normalizeSlots([{parte:'capa',ordem:1,laminasDe:30,laminasAte:20}],'album'),/invertida/);
 assert.deepEqual(c.normalizeSlots([{parte:'lamina',ordem:1,rotulo:'',codigo:''}],'album')[0].codigo,null);
});

const albumItem=(id,sheets,quantity=1,stock='800 g',finish='Fosco')=>({productId:id,quantity,product:{id,name:id,kind:'album'},configuration:{sheets:`${sheets} lâminas`,stock,finish}});
const fill=slots=>slots.map(s=>({...s,codigo:s.parte==='lamina'?({'500 g Fosco':2874,'500 g Brilho':2520,'800 g Fosco':2561,'800 g Brilho':2543})[s.gramatura+' '+s.acabamento]:s.parte==='capa'?(s.gramatura==='800 g'?3204:3193)+((s.laminasDe??10)-10)/5:s.codigo}));

test('OS: lâmina pela gramatura e acabamento; capa Anti-Risco pela faixa e gramatura',()=>{
 const p=product('album-24x34-antirrisco');
 const map=[{siteProductId:p.id,laminaCodigo:null,capaCodigo:null,estojoCodigo:null,tipo:'album',slots:fill(c.defaultSlots(p,'cada_5'))}];
 assert.deepEqual(m.orderToOsBody({id:ORDER,items:[albumItem(p.id,23,2,'800 g','Fosco')]},map,10).produtos,[{codigo:2561,quantidade:46},{codigo:3206,quantidade:2}]);
 assert.deepEqual(m.orderToOsBody({id:ORDER,items:[albumItem(p.id,60,1,'500 g','Brilho')]},map,10).produtos,[{codigo:2520,quantidade:60},{codigo:3203,quantidade:1}]);
 assert.equal(m.laminaCodeFor(map,albumItem(p.id,10,1,'500g','fosco')),2874,'aceita "500g" e minúsculas');
 assert.throws(()=>m.orderToOsBody({id:ORDER,items:[{...albumItem(p.id,20),configuration:{sheets:'20 lâminas'}}]},map,10),/gramatura e o acabamento/);
});

test('OS: 1500 g com 25 lâminas usa a capa de 21 a 40',()=>{
 const p=product('album-30x30-1500-gramas');
 const slots=c.defaultSlots(p,'faixas_1500').map(s=>({...s,codigo:s.parte==='lamina'?1:s.laminasDe===1?20:40}));
 const body=m.orderToOsBody({id:ORDER,items:[albumItem(p.id,25)]},[{siteProductId:p.id,laminaCodigo:1,capaCodigo:null,estojoCodigo:null,tipo:'album',slots}],10);
 assert.deepEqual(body.produtos,[{codigo:1,quantidade:25},{codigo:40,quantidade:1}]);
});

test('22x30 1500 g: limitado a 20 lâminas (só existe a capa até 20)',()=>{
 const p=product('album-22x30-1500-gramas');
 assert.equal(c.defaultSlots(p,'faixas_1500').filter(s=>s.parte==='capa').length,1);
 const {productSheetOptions}=load('src/lib/album-options.ts');
 assert.equal(productSheetOptions(p).at(-1),'20 lâminas');
 assert.equal(productSheetOptions(product('album-24x30-1500-gramas')).at(-1),'40 lâminas');
});

test('Tecido: só lâminas; Acrílico/PS/Vidro: 1 capa',()=>{
 const p=product('album-24x24-tecido');
 assert.equal(c.defaultCapaRegra(p),'nenhuma');
 assert.equal(c.defaultSlots(p).filter(s=>s.parte==='capa').length,0);
 const slots=c.defaultSlots(p).map(s=>({...s,codigo:7}));
 assert.deepEqual(m.orderToOsBody({id:ORDER,items:[albumItem(p.id,20)]},[{siteProductId:p.id,laminaCodigo:null,capaCodigo:null,estojoCodigo:null,tipo:'album',slots}],10).produtos,[{codigo:7,quantidade:20}]);
 for(const id of ['album-30x30-acrilico','album-24x34-ps','album-30x40-vidro'])assert.equal(c.defaultSlots(product(id)).filter(s=>s.parte==='capa').length,1,id);
});

test('Lista de códigos da produção (database/sax-codigos.json) cobre todos os álbuns sem buracos',()=>{
 const file=require('../database/sax-codigos.json').produtos;
 for(const p of catalog.filter(p=>p.id.startsWith('album-'))){
  const entry=file[p.id];assert.ok(entry,p.id);
  const expected=c.defaultSlots(p,entry.capaRegra);
  assert.equal(entry.codigos.length,expected.length,p.id+': um código para cada espaço');
  for(const s of expected)assert.ok(entry.codigos.some(x=>x.parte===s.parte&&(x.gramatura??null)===(s.gramatura??null)&&(x.acabamento??null)===(s.acabamento??null)&&(x.laminasDe??null)===(s.laminasDe??null)),p.id+' '+s.rotulo);
 }
 const ar=file['album-24x34-antirrisco'].codigos;
 assert.deepEqual(ar.filter(x=>x.parte==='lamina').map(x=>x.codigo),[2874,2520,2561,2543]);
 assert.equal(ar.find(x=>x.laminasDe===10&&x.gramatura==='500 g').codigo,3193);
 assert.equal(ar.find(x=>x.laminasDe===60&&x.gramatura==='800 g').codigo,3214);
});

test('OS: estojo manda os 3 códigos por unidade',()=>{
 const slots=c.defaultSlots(estojoAvulso).map((s,i)=>({...s,codigo:900+i}));
 const body=m.orderToOsBody({id:ORDER,items:[{productId:'estojo-30x30',quantity:2,product:{id:'estojo-30x30',name:'Estojo',kind:'case'}}]},[{siteProductId:'estojo-30x30',laminaCodigo:null,capaCodigo:null,estojoCodigo:null,tipo:'estojo',slots}],10);
 assert.deepEqual(body.produtos,[{codigo:900,quantidade:2},{codigo:901,quantidade:2},{codigo:902,quantidade:2}]);
});

test('OS não sai com código em branco e diz qual falta',()=>{
 const p=product('album-24x34-antirrisco');
 const slots=c.defaultSlots(p,'cada_5').map(s=>s.parte==='lamina'?{...s,codigo:3035}:s);
 assert.throws(()=>m.orderToOsBody({id:ORDER,items:[albumItem(p.id,30)]},[{siteProductId:p.id,laminaCodigo:3035,capaCodigo:null,estojoCodigo:null,tipo:'album',slots}],10),/Faltam códigos do SAX.*30 lâminas/);
});

test('Kit (álbum + estojo): lâminas, capa e um código de estojo; preço soma capa e estojo',()=>{
 const kit=product('estojo-30x30');
 assert.equal(kit.kind,'kit');
 const slots=c.defaultSlots(kit,'unica');
 assert.equal(slots.filter(s=>s.parte==='lamina').length,4);
 assert.equal(slots.filter(s=>s.parte==='capa').length,1);
 assert.deepEqual(slots.filter(s=>s.parte==='componente').map(s=>s.rotulo),['Estojo 30 × 30 cm']);
 assert.doesNotThrow(()=>c.normalizeSlots([{parte:'componente',ordem:1,codigo:2868}],'kit'));
 assert.ok(kit.albumPricing.every(r=>r.bindingCents===5900+8000));
});

test('OS: kit manda lâminas × kits, a capa e o estojo',()=>{
 const kit=product('estojo-30x30');
 const codes={lamina:{'500 g Brilho':2670,'500 g Fosco':2878,'800 g Brilho':2672,'800 g Fosco':2630},capa:2843,componente:2868};
 const slots=c.defaultSlots(kit,'unica').map(s=>({...s,codigo:s.parte==='lamina'?codes.lamina[s.gramatura+' '+s.acabamento]:codes[s.parte]}));
 const item={productId:kit.id,quantity:2,product:{id:kit.id,name:kit.name,kind:'kit'},configuration:{size:'30 × 30 cm',sheets:'20 lâminas',cover:'PS',finish:'Brilho',stock:'500 g'}};
 const body=m.orderToOsBody({id:ORDER,items:[item]},[{siteProductId:kit.id,laminaCodigo:null,capaCodigo:null,estojoCodigo:2868,tipo:'kit',slots}],10);
 assert.deepEqual(body.produtos,[{codigo:2670,quantidade:40},{codigo:2843,quantidade:2},{codigo:2868,quantidade:2}]);
});
