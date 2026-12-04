const test=require('node:test'),assert=require('node:assert/strict'),load=require('./load-ts.cjs');
const {bookPlan,cropBoxes}=load('src/lib/approval-album.ts');
const {validatePages}=load('src/lib/approval.ts');
const page=(index,width,height,extra={})=>({index,label:String(index),width,height,...extra});
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,`${a} != ${b}`);

test('Capa inteira: frente fechada primeiro, lâminas e o verso no fim, recortados da mesma imagem',()=>{
 const plan=bookPlan([page(-1,1000,300,{spine:.1}),page(0,1600,500),page(1,1600,500)]);
 assert.deepEqual(plan.stops.map(s=>s.kind),['front','spread','spread','back']);
 close(plan.stops[0].from,.55);close(plan.stops[0].to,1);
 close(plan.stops[3].from,0);close(plan.stops[3].to,.45);
 assert.equal(plan.stops[3].pos,0);
 close(plan.spine.from,.45);close(plan.spine.to,.55);
 close(plan.faceRatio,.45*1000/300);
});
test('Capa inteira de versão antiga (sem a medida do dorso): reconhece pela largura',()=>{
 const plan=bookPlan([page(-1,1000,300),page(0,1600,500)]);
 assert.deepEqual(plan.stops.map(s=>s.kind),['front','spread','back']);
 assert.ok(plan.spine&&plan.spine.to>plan.spine.from);
});
test('Capa e verso separados; só a frente vira verso liso; sem capa só as lâminas',()=>{
 const separate=bookPlan([page(-1,1000,1000),page(0,2000,1000),page(-2,1000,1000)]);
 assert.deepEqual(separate.stops.map(s=>[s.kind,s.pos]),[['front',0],['spread',1],['back',2]]);
 assert.equal(separate.spine,null);
 const front=bookPlan([page(-1,1000,1000),page(0,2000,1000)]);
 assert.deepEqual(front.stops.map(s=>[s.kind,s.pos]),[['front',0],['spread',1],['back',null]]);
 assert.deepEqual(bookPlan([page(0,2000,1000),page(1,2000,1000)]).stops.map(s=>s.kind),['spread','spread']);
});
test('Números das fotos da capa: só os que caem no recorte, nas coordenadas do recorte',()=>{
 const boxes=[{n:1,x:.05,y:0,w:.3,h:1},{n:2,x:.6,y:.1,w:.3,h:.5}];
 const front=cropBoxes(boxes,.55,1);
 assert.deepEqual(front.map(b=>b.n),[2]);
 close(front[0].x,(.6-.55)/.45);close(front[0].w,.3/.45);
 assert.deepEqual(cropBoxes(boxes,0,1),boxes);
});
test('A medida do dorso só vale na capa e dentro do limite',()=>{
 const pages=validatePages([{index:-1,label:'Capa',spine:.08},{index:0,label:'1',spine:.08},{index:1,label:'2'}]);
 assert.equal(pages[0].spine,.08);assert.equal(pages[1].spine,undefined);
 assert.equal(validatePages([{index:-1,label:'Capa',spine:.9}])[0].spine,undefined);
});
