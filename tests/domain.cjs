const test=require('node:test');const assert=require('node:assert/strict');const load=require('./load-ts.cjs');
const pricing=load('src/lib/pricing.ts');const layouts=load('src/lib/layout-projects.ts');const validation=load('src/lib/product-validation.ts');
const product={id:'p',kind:'album',name:'P',category:'C',color:'#c7b79b',description:'D',options:{sizes:['Quadrado'],sheets:['15 lâminas','20 lâminas'],covers:['Linho'],finishes:['Fosco']},albumPricing:[{size:'Quadrado',stock:'500 g',finish:'Fosco',bindingCents:10000,sheetCents:500,maxSheets:15}]};
const selection={size:'Quadrado',sheets:'15 lâminas',cover:'Linho',finish:'Fosco',stock:'500 g'};
test('Preço do álbum soma encadernado e lâminas da combinação escolhida',()=>{assert.equal(pricing.productPrice(product,selection),17500);assert.deepEqual(pricing.albumPriceBreakdown(product,selection),{bindingCents:10000,sheetCents:500,sheets:15,totalCents:17500});});
test('Combinação sem preço publicado fica sem valor',()=>{assert.equal(pricing.productPrice(product,{...selection,stock:'800 g'}),null);assert.equal(pricing.productPrice(product,{...selection,finish:'Brilho'}),null);assert.equal(pricing.productPrice(product,{...selection,sheets:'20 lâminas'}),null);assert.equal(pricing.productPrice(product,{...selection,sheets:'17 lâminas'}),null);});
test('Produto de demonstração nunca tem preço; produto simples usa o preço cadastrado',()=>{assert.equal(pricing.productPrice({...product,isDemo:true},selection),null);const simple={...product,kind:'accessory',albumPricing:undefined};assert.equal(pricing.productPrice({...simple,priceCents:9900},selection),9900);assert.equal(pricing.productPrice(simple,selection),null);});
test('Layouts preservam fotos e enquadramento ao expandir',()=>{const spread={id:'x',layout:'dupla',slots:[{photoId:'foto',x:30,y:70},{photoId:null,x:50,y:50}]};const next=layouts.changeLayout(spread,'quatro');assert.equal(next.slots.length,4);assert.deepEqual(next.slots[0],spread.slots[0]);assert.equal(next.slots[2].photoId,null);assert.equal(spread.slots.length,2);});
test('Layouts cobrem toda a área sem espaços fora dos limites',()=>{for(const layout of ['inteira','dupla','quatro']){const rs=layouts.rectangles(layout);assert.equal(rs.reduce((sum,r)=>sum+r.w*r.h,0),1);for(const r of rs){assert.ok(r.x+r.w<=1);assert.ok(r.y+r.h<=1);}}});
test('Cadastro de modelo rejeita campos incompletos e formatos perigosos',()=>{assert.throws(()=>validation.parseProduct({}));assert.throws(()=>validation.parseProduct({id:'../arquivo'}));const p=validation.parseProduct({id:'novo',name:'Novo álbum',category:'Clássicos',description:'Exemplo',color:'#c7b79b',options:{sizes:['Quadrado','Quadrado'],sheets:['20 lâminas'],covers:['Linho'],finishes:['Fosco']}});assert.deepEqual(p.options.sizes,['Quadrado']);});

test('Destino depois do login aceita as áreas da conta e recusa endereços externos',()=>{
 const {loginDestination}=require('./load-ts.cjs')('src/lib/login-destination.ts');
 assert.equal(loginDestination('/minha-conta/pedidos'),'/minha-conta/pedidos');
 assert.equal(loginDestination('/minha-conta/dados'),'/minha-conta/dados');
 for(const bad of ['//evil.com','/minha-conta/../admin','/minha-conta/pedidos?x=1','https://evil.com','/minha-contaX'])assert.equal(loginDestination(bad),'/minha-conta');
});
