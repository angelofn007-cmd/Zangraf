const test=require('node:test'),assert=require('node:assert/strict'),load=require('./load-ts.cjs');
const {normalizeRotation,snapRotation,pointerAngle,unrotateDelta,keepAnchor}=load('src/lib/frame-rotation.ts');
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,`${a} ≠ ${b}`);

test('Giro fica entre 0 e 360',()=>{
 assert.equal(normalizeRotation(360),0);
 assert.equal(normalizeRotation(-90),270);
 assert.equal(normalizeRotation(725),5);
 assert.equal(normalizeRotation(359.97),0);
 assert.equal(normalizeRotation(NaN),0);
});

test('Trava leve em 0, 90, 180, 270 e 360',()=>{
 assert.equal(snapRotation(4),0);
 assert.equal(snapRotation(356),0);
 assert.equal(snapRotation(87),90);
 assert.equal(snapRotation(184.5),180);
 assert.equal(snapRotation(-88),270);
 assert.equal(snapRotation(45),45);
 assert.equal(snapRotation(97),97,'fora da trava continua livre');
 assert.equal(snapRotation(52,true),45,'Shift anda de 15 em 15');
});

test('Ângulo do ponteiro: 0 em cima, sentido do relógio',()=>{
 near(pointerAngle(0,0,0,-10),0);
 near(pointerAngle(0,0,10,0),90);
 near(pointerAngle(0,0,0,10),180);
 near(pointerAngle(0,0,-10,0),-90);
});

test('Arrastar dentro do quadro girado segue o quadro',()=>{
 const d=unrotateDelta(10,0,90);near(d.dx,0);near(d.dy,-10);
 const z=unrotateDelta(3,4,0);assert.deepEqual(z,{dx:3,dy:4});
});

test('Redimensionar quadro girado: o canto oposto não sai do lugar',()=>{
 const W=200,H=100,deg=30,rad=deg*Math.PI/180;
 const before={x:.2,y:.2,w:.3,h:.4},after={x:.2,y:.2,w:.4,h:.5};
 const fixed=keepAnchor(before,after,'se',deg,W,H);
 const corner=r=>{const cx=(r.x+r.w/2)*W,cy=(r.y+r.h/2)*H,x=r.x*W-cx,y=r.y*H-cy;return [cx+x*Math.cos(rad)-y*Math.sin(rad),cy+x*Math.sin(rad)+y*Math.cos(rad)];};
 const [a,b]=corner(before),[c,d]=corner(fixed);near(a,c);near(b,d);
 assert.equal(fixed.w,.4);assert.equal(fixed.h,.5);
 assert.deepEqual(keepAnchor(before,after,'se',0,W,H),after,'sem giro, nada muda');
});

test('Quadro girado rente à borda continua pela sangria (90°, 180°, 270°)',()=>{
 const {rotatedImageBox}=load('src/lib/frame-rotation.ts');
 const page={w:600,h:300},bleed=3;
 // Página inteira girada 180°: sangria nos quatro lados, igual ao quadro reto
 assert.deepEqual(rotatedImageBox({x:0,y:0,w:600,h:300},180,page.w,page.h,bleed),{x:-3,y:-3,w:606,h:306});
 // Quadro encostado só à esquerda, girado 180°: depois de girar ele continua encostado à esquerda,
 // então a sangria vai para o lado direito do quadro antes de girar
 assert.deepEqual(rotatedImageBox({x:0,y:50,w:100,h:200},180,page.w,page.h,bleed),{x:0,y:50,w:103,h:200});
 // Quadro 200×100 no canto de cima, girado 90°: vira 100×200 com o mesmo centro (100,50),
 // ocupa x 50..150 e y -50..150 → passa da borda de cima, não da de baixo nem dos lados.
 const r=rotatedImageBox({x:0,y:0,w:200,h:100},90,page.w,page.h,bleed);
 // Em cima da página = lado esquerdo do quadro antes de girar
 assert.deepEqual(r,{x:-3,y:0,w:203,h:100});
 // Ângulo qualquer: só o quadro, sem sangria
 assert.deepEqual(rotatedImageBox({x:0,y:0,w:600,h:300},30,page.w,page.h,bleed),{x:0,y:0,w:600,h:300});
});
