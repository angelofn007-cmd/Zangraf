const test=require('node:test'),assert=require('node:assert/strict');
const load=require('./load-ts.cjs');
const {overlap,mergeFace,tileRegions,plausibleTileFace,MAX_TILES}=load('src/lib/face-detect.ts');

test('tileRegions: limita a quantidade e cobre a foto toda',()=>{
 for(const [w,h] of [[3000,2000],[4000,3000],[2000,2000],[3000,4000],[8000,2000],[1200,800],[100,100]]){
  const tiles=tileRegions(w,h);
  assert.ok(tiles.length>=1&&tiles.length<=MAX_TILES,`${w}x${h}: ${tiles.length}`);
  for(const t of tiles){assert.ok(t.x>=-1e-9&&t.y>=-1e-9&&t.x+t.w<=1+1e-9&&t.y+t.h<=1+1e-9);assert.ok(Math.abs(t.w*w-t.h*h)<1e-6,'quadrado em pixels');}
 }
 const tiles=tileRegions(3000,2000);
 assert.ok(Math.min(...tiles.map(t=>t.x))<1e-9&&Math.max(...tiles.map(t=>t.x+t.w))>1-1e-9);
 assert.ok(Math.min(...tiles.map(t=>t.y))<1e-9&&Math.max(...tiles.map(t=>t.y+t.h))>1-1e-9);
 assert.deepEqual(tileRegions(0,10),[]);
});

test('mergeFace: mesmo rosto vira um só, fica a caixa do modelo de perto',()=>{
 const found=[];
 mergeFace(found,{x:.1,y:.1,w:.2,h:.2},.7,false);
 mergeFace(found,{x:.11,y:.1,w:.19,h:.2},.6,true);
 mergeFace(found,{x:.6,y:.6,w:.1,h:.1},.8,true);
 assert.equal(found.length,2);
 assert.equal(found[0].near,true);assert.equal(found[0].box.w,.19);assert.equal(found[0].score,.7);
 assert.ok(overlap({x:0,y:0,w:.1,h:.1},{x:0,y:0,w:.05,h:.1})>.99);
});

test('plausibleTileFace: descarta fraco, torto, enorme e cortado na borda do pedaço',()=>{
 const region={x:.3,y:0,w:.35,h:.5};
 const ok={x:.4,y:.1,w:.08,h:.12};// 3000x2000: 240x240 px
 assert.equal(plausibleTileFace(ok,.8,region,3000,2000),true);
 assert.equal(plausibleTileFace(ok,.55,region,3000,2000),false);
 assert.equal(plausibleTileFace({...ok,h:.4},.8,region,3000,2000),false);
 assert.equal(plausibleTileFace({x:.3,y:.1,w:.08,h:.12},.8,region,3000,2000),false);// colado na borda esquerda interna
 assert.equal(plausibleTileFace({x:.4,y:.01,w:.08,h:.12},.8,{x:.3,y:0,w:.35,h:.5},3000,2000),true);// borda da foto não conta
 assert.equal(plausibleTileFace({x:.4,y:.39,w:.08,h:.11},.8,region,3000,2000),false);// cortado embaixo
 assert.equal(plausibleTileFace({x:.31,y:.05,w:.33,h:.45},.9,region,3000,2000),false);// ocupa o pedaço todo
});
