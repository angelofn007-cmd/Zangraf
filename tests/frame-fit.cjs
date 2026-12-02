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
