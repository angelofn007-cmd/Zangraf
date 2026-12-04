const test=require('node:test'),assert=require('node:assert/strict'),load=require('./load-ts.cjs');
const {fitFrameToPhoto,frameImageAspect}=load('src/lib/frame-fit.ts');
const spec={widthMm:210,heightMm:297,bleedMm:3,dpi:300,exportMode:'page'};
const within=(a,b)=>Math.abs(a/b-1)<.01;
for(const [name,rect,gutter,spacing] of [
 ['quadro inteiro',{x:0,y:0,w:1,h:1},true,undefined],
 ['quadro no meio',{x:.2,y:.1,w:.5,h:.6},true,undefined],
 ['com espaços',{x:.05,y:.05,w:.45,h:.9},true,{marginMm:10,gapMm:6}],
 ['capa sem emenda',{x:.1,y:.1,w:.8,h:.4},false,{marginMm:5,gapMm:4}],
]) for(const aspect of [.5,.75,1,1.5,2.4]){
 test(`${name}: proporção ${aspect}`,()=>{
  const out=fitFrameToPhoto(rect,aspect,spec,gutter,spacing);
  assert.ok(within(frameImageAspect(out,spec,gutter,spacing),aspect),'proporção visível');
  assert.ok(out.x>=rect.x-1e-9&&out.y>=rect.y-1e-9&&out.x+out.w<=rect.x+rect.w+1e-9&&out.y+out.h<=rect.y+rect.h+1e-9,'dentro do original');
  assert.ok(Math.abs((out.x+out.w/2)-(rect.x+rect.w/2))<1e-9&&Math.abs((out.y+out.h/2)-(rect.y+rect.h/2))<1e-9,'centralizado');
 });
}
test('Entrada inválida devolve o mesmo retângulo',()=>{
 const rect={x:0,y:0,w:1,h:1};
 assert.equal(fitFrameToPhoto(rect,0,spec,true),rect);
});

{
 const {fitPhotoInSpread,frameImageAspect:aspectOf}=load('src/lib/frame-fit.ts');
 const {frameGeometry}=load('src/lib/layout-projects.ts');
 const pages=[{x:0,y:0,w:.5,h:1},{x:.5,y:0,w:.5,h:1}],spacing={marginMm:4,gapMm:2};
 test('Duas fotos lado a lado: a mais larga fica inteira, apoiada embaixo e encostada na outra',()=>{
  const out=fitPhotoInSpread(pages,1,1.4,spec,true,spacing);
  assert.equal(out.spacing.gapMm,0);assert.equal(out.spacing.marginMm,4);
  const [a,b]=out.frames;
  assert.deepEqual(a,pages[0]);
  assert.ok(Math.abs(b.y+b.h-1)<1e-9,'apoiada embaixo');assert.ok(b.y>.05,'sobra só em cima');
  const ga=frameGeometry(a,spec,true,out.spacing).trim,gb=frameGeometry(b,spec,true,out.spacing).trim;
  assert.ok(Math.abs(ga.x+ga.w-gb.x)<.01,'sem espaço entre as fotos');
  assert.ok(Math.abs(ga.y+ga.h-(gb.y+gb.h))<.01,'mesma base');
  assert.ok(within(aspectOf(b,spec,true,out.spacing),1.4));
 });
 test('Duas fotos lado a lado: a estreita encosta na dobra, do lado da outra foto',()=>{
  const out=fitPhotoInSpread(pages,0,.4,spec,true,spacing);
  const a=out.frames[0];
  assert.ok(Math.abs(a.x+a.w-.5)<1e-9);assert.equal(a.h,1);
  assert.ok(within(aspectOf(a,spec,true,out.spacing),.4));
 });
 test('Outros layouts continuam com o quadro centralizado e o espaço entre fotos',()=>{
  const three=[{x:0,y:0,w:.5,h:1},{x:.5,y:0,w:.5,h:.5},{x:.5,y:.5,w:.5,h:.5}];
  const out=fitPhotoInSpread(three,0,1.4,spec,true,spacing);
  assert.equal(out.spacing,spacing);
  const f=out.frames[0];assert.ok(Math.abs(f.y-(1-f.h)/2)<1e-9);
 });
}
