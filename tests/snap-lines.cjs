const test=require('node:test'),assert=require('node:assert/strict'),load=require('./load-ts.cjs');
const {spreadSnapLines,coverSnapLines,snapStart}=load('src/lib/snap-lines.ts');
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-9,`${a} ≠ ${b}`);

test('Lâmina: 3 travas verticais e 1 horizontal',()=>{
 assert.deepEqual(spreadSnapLines(true),{x:[.25,.5,.75],y:[.5]});
 assert.deepEqual(spreadSnapLines(false),{x:[.5],y:[.5]});
});

test('Capa inteira: meio do verso, do dorso e da frente, sem a margem que dobra',()=>{
 const margins={topMm:20,rightMm:20,bottomMm:20,leftMm:20};
 const lines=coverSnapLines({widthMm:566,heightMm:395,bleedMm:0,margins,wrap:true,spineMm:30});
 const left=20/566,right=1-20/566,half=15/566;
 near(lines.x[0],(left+.5-half)/2);near(lines.x[1],.5);near(lines.x[2],(.5+half+right)/2);
 near(lines.x[0]+lines.x[2],1);
 near(lines.y[0],.5);
 assert.equal(lines.edgeX,undefined,'sem debruagem fora do Anti-Risco');
});

test('Anti-Risco: travas nas bordas da debruagem',()=>{
 const lines=coverSnapLines({widthMm:566,heightMm:395,bleedMm:0,wrap:true,spineMm:30,hingeMm:15});
 near(lines.edgeX[0],.5-30/566);near(lines.edgeX[1],.5+30/566);
});

test('Capa só da frente: meio da área visível',()=>{
 const lines=coverSnapLines({widthMm:300,heightMm:300,bleedMm:5,margins:{topMm:25,rightMm:5,bottomMm:5,leftMm:25},wrap:false,spineMm:0});
 near(lines.x[0],(20/300+1)/2);near(lines.y[0],(20/300+1)/2);
});

test('Trava: o centro gruda na linha só quando chega perto',()=>{
 near(snapStart(.39,.2,[.5],undefined,.02),.4);
 near(snapStart(.2,.2,[.5],undefined,.02),.2);
 near(snapStart(.31,.2,[.25,.5,.75],undefined,.1),.4,'pega a linha mais próxima');
});

test('Trava de borda: o lado esquerdo ou o direito encosta na debruagem',()=>{
 near(snapStart(.555,.2,[],[.55],.01),.55);
 near(snapStart(.245,.2,[],[.45],.01),.25);
});
