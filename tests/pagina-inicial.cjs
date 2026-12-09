const test=require('node:test'),assert=require('node:assert/strict'),load=require('./load-ts.cjs');
const {parseProduct}=load('src/lib/product-validation.ts');

// Estojo simples, com duas fotos, para testar as marcações da página inicial (carrossel e destaques).
const base={id:'estojo-teste',name:'Estojo teste',category:'Estojos',description:'Estojo para teste.',color:'#123456',kind:'case',
  options:{sizes:['30 × 30 cm'],sheets:[],covers:[],finishes:[]},imageUrl:'/catalogo/a.jpg',imageUrls:['/catalogo/a.jpg','/catalogo/b.jpg']};

test('Página inicial: o produto guarda a posição no carrossel, a foto dele e a posição nos destaques',()=>{
  const p=parseProduct({...base,homeFan:2,homeFanImage:'/catalogo/b.jpg',homeFeatured:7});
  assert.equal(p.homeFan,2);assert.equal(p.homeFanImage,'/catalogo/b.jpg');assert.equal(p.homeFeatured,7);
  const none=parseProduct(base);
  assert.equal(none.homeFan,undefined);assert.equal(none.homeFeatured,undefined);
});

test('Página inicial: rejeita posição fora do lugar e foto que não é do produto',()=>{
  assert.throws(()=>parseProduct({...base,homeFan:4}),/carrossel/);
  assert.throws(()=>parseProduct({...base,homeFan:'1'}),/carrossel/);
  assert.throws(()=>parseProduct({...base,homeFeatured:13}),/destaques/);
  assert.throws(()=>parseProduct({...base,homeFeatured:1.5}),/destaques/);
  assert.throws(()=>parseProduct({...base,homeFan:1,homeFanImage:'/catalogo/outra.jpg'}),/foto do carrossel/);
});

test('Página inicial: sem carrossel, a foto do carrossel é descartada',()=>{
  const p=parseProduct({...base,homeFanImage:'/catalogo/b.jpg'});
  assert.equal(p.homeFanImage,undefined);
});
