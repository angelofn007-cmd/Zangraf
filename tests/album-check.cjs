const test=require('node:test'),assert=require('node:assert/strict'),load=require('./load-ts.cjs');
const {checkAlbum,issueGroups,isCoverBlank,textBox}=load('src/lib/album-check.ts');
const {createProject,createSpread,emptySlot}=load('src/lib/layout-projects.ts');

const photo=(id,width=6000,height=4000,name=id+'.jpg')=>({id,name,blob:{size:width},width,height});
const slot=(photoId,extra={})=>({...emptySlot(),photoId,...extra});
const kinds=issues=>issues.map(i=>i.kind).sort();

/** Álbum de 1 lâmina 30×30 cm com duas fotos boas, uma em cada página. */
function album(){
 const project=createProject();
 project.photos=[photo('a'),photo('b')];
 project.cover.color='#123456';
 project.spreads=[{...createSpread('dupla'),slots:[slot('a'),slot('b')]}];
 return project;
}

test('Álbum correto não tem problemas',()=>{
 assert.deepEqual(checkAlbum(album()),[]);
});

test('Foto pequena demais: abaixo de 100 DPI borrada (erro), abaixo de 200 no limite (aviso), apontando lâmina e quadro',()=>{
 const project=album();
 project.photos=[photo('a',600,900),photo('b',1600,2400)]; // 51 e 135 DPI
 const issues=checkAlbum(project);
 const low=issues.find(i=>i.kind==='low-dpi'),limit=issues.find(i=>i.kind==='limit-dpi');
 assert.equal(low.level,'error');assert.equal(low.page,0);assert.equal(low.frame,0);
 assert.equal(limit.level,'warning');assert.equal(limit.frame,1);
});

test('Quadro vazio e lâmina em branco',()=>{
 const project=album();
 project.spreads[0].slots[1]=emptySlot();
 project.spreads.push(createSpread('dupla'));
 const issues=checkAlbum(project);
 assert.equal(issues.filter(i=>i.kind==='empty-frame').length,1,'só o quadro vazio da lâmina 1');
 assert.equal(issues.filter(i=>i.kind==='empty-spread'&&i.page===1).length,1,'lâmina vazia: um aviso só');
});

test('Mesma foto usada duas vezes (ou o mesmo arquivo importado de novo) é apontada em cada repetição',()=>{
 const project=album();
 project.photos.push(photo('a2',6000,4000,'a.jpg'));
 project.spreads.push({...createSpread('dupla'),slots:[slot('a'),slot('a2')]});
 const dup=checkAlbum(project).filter(i=>i.kind==='duplicate');
 assert.equal(dup.length,2);
 assert.ok(dup.every(i=>i.page===1));
 assert.match(dup[0].detail,/Lâmina 1/);
});

test('Foto atravessando a dobra não gera aviso quando não se sabe dos rostos',()=>{
 const project=album();
 project.spreads=[{...createSpread('inteira'),slots:[slot('a')]}];
 assert.deepEqual(kinds(checkAlbum(project)),[]);
});

test('Rosto na dobra do meio da lâmina não gera aviso',()=>{
 const project=album();
 project.photos=[photo('a',8000,4000)];
 project.spreads=[{...createSpread('inteira'),slots:[slot('a')]}];
 assert.deepEqual(kinds(checkAlbum(project,()=>[{x:.5,y:.4}])),[]);
});

test('Rosto no dorso da capa inteira é erro; rosto do lado não é; capa separada não tem dobra',()=>{
 const project=album();
 project.photos.push(photo('c',8000,4000));
 const spec={...project.printSpec,widthMm:600,heightMm:300};
 project.productionModel={id:'m',variantId:'v',version:'1',name:'M',sheets:1,coverMode:'wrap',front:spec,back:spec,page:project.printSpec};
 project.cover={...(project.cover||{}),photo:slot('c')};
 const faceOn=x=>id=>id==='c'?[{x,y:.4}]:[];
 assert.deepEqual(kinds(checkAlbum(project,faceOn(.5))),['face-margin']);
 assert.equal(checkAlbum(project,faceOn(.5))[0].page,-1);
 assert.deepEqual(kinds(checkAlbum(project,faceOn(.2))),[]);
 project.productionModel.coverMode='separate';
 assert.deepEqual(kinds(checkAlbum(project,faceOn(.5))).filter(k=>k==='face-margin'),[]);
});

test('Texto encostado na borda é erro; texto na dobra não avisa',()=>{
 const base={id:'t',text:'Nossa história',width:30,fontSize:28,fontFamily:'Montserrat',color:'#000',bold:false,italic:false,align:'left'};
 const project=album();
 project.spreads[0].texts=[{...base,x:.5,y:40}];
 assert.deepEqual(kinds(checkAlbum(project)),['text-edge']);
 project.spreads[0].texts=[{...base,x:45,y:40,width:10,align:'left',text:'Para sempre nós dois juntos'}];
 assert.deepEqual(kinds(checkAlbum(project)),[]);
 project.spreads[0].texts=[{...base,x:10,y:40}];
 assert.deepEqual(kinds(checkAlbum(project)),[]);
});

test('Texto centralizado numa caixa larga é medido pelo que ocupa de verdade',()=>{
 const box=textBox({text:'Oi',x:0,y:0,width:100,fontSize:20,align:'center'},600,300);
 assert.ok(box.left>280&&box.right<320);
});

test('Caixa de texto mais alta centraliza o texto na vertical',()=>{
 const base={id:'t',text:'Oi',x:10,y:10,width:50,fontSize:20,fontFamily:'Arial',color:'#000',bold:false,italic:false,align:'left'};
 const short=textBox(base,300,300),tall=textBox({...base,height:40},300,300);
 assert.ok(tall.top>short.top,'o texto desce para o meio da caixa');
 assert.ok(Math.abs((tall.top-30)-(30+120-tall.bottom))<1e-6,'mesma folga em cima e embaixo');
});

test('Capa em branco avisa sem impedir; qualquer conteúdo na capa ou capa sem personalização tira o aviso',()=>{
 const project=album();project.cover.color='#ffffff';
 const issue=checkAlbum(project).find(i=>i.kind==='blank-cover');
 assert.equal(issue.level,'warning');assert.equal(issue.page,-1);
 const text={text:'Ana e Léo',x:10,y:10,width:80,fontSize:20};
 for(const change of [{photo:slot('a')},{color:'#000000'},{surface:'marmore'},{texture:'linen'},{backgroundPhotoId:'a'},{icons:[{}]},{texts:[text]}])
  assert.equal(isCoverBlank({...project,cover:{...project.cover,...change}}),false,JSON.stringify(change));
 for(const change of [{texture:'none'},{texts:[{...text,text:'  '}]}])assert.equal(isCoverBlank({...project,cover:{...project.cover,...change}}),true);
 assert.equal(isCoverBlank({...project,productionModel:{coverMode:'none'}}),false);
});

test('Rosto na margem escura avisa; dentro da área segura, fora do quadro ou pequeno ao fundo não avisa',()=>{
 const project=album();project.photos=[photo('a',8000,4000)];
 project.spreads=[{...createSpread('inteira'),slots:[slot('a')]}];
 const face=(x,y,w=.1,h=.2)=>({x:x+w/2,y:y+h/2,size:w*h,box:{x,y,w,h}});
 const kindsOf=(...faces)=>kinds(checkAlbum(project,()=>faces));
 assert.deepEqual(kindsOf(face(.4,.4)),[]);
 assert.deepEqual(kindsOf(face(.4,-.05)),['face-margin'],'em cima');
 assert.deepEqual(kindsOf(face(.4,.4),face(.02,.3,.02,.03)),[],'pessoa pequena ao fundo');
 assert.deepEqual(kindsOf(face(.4,-.17)),[],'só uma pontinha do rosto no quadro');
 project.spreads[0].spacing={marginMm:4,gapMm:0};
 assert.deepEqual(kindsOf(face(.4,-.1)),['face-margin'],'com a borda branca de 4 mm do Montar');
 project.spreads[0].spacing={marginMm:20,gapMm:0};
 assert.deepEqual(kindsOf(face(.4,-.1)),[],'foto longe da margem');
 delete project.spreads[0].spacing;
 const edge=face(0,.4,.04,.1);
 assert.deepEqual(kindsOf(edge),['face-margin'],'na esquerda');
 project.spreads[0].slots[0].flipX=true;
 assert.deepEqual(kindsOf(edge),['face-margin'],'espelhada: cai na direita');
 assert.deepEqual(kindsOf(face(.5,.4,.04,.1)),[]);
});

test('Anti-Risco: rosto na faixa clara ao lado do dorso avisa; nas outras capas não',()=>{
 const project=album();project.photos.push(photo('c',8000,4000));
 const spec={...project.printSpec,widthMm:600,heightMm:300};
 project.productionModel={id:'m',variantId:'v',version:'1',name:'Anti-Risco',sheets:1,coverMode:'wrap',front:spec,back:spec,page:project.printSpec};
 project.cover={...project.cover,photo:slot('c')};
 const found=()=>kinds(checkAlbum(project,id=>id==='c'?[{x:.52,y:.4}]:[]));
 assert.deepEqual(found(),['face-margin']);
 project.productionModel.name='1500 gramas';
 assert.deepEqual(found(),[]);
});

test('A revisão tem um grupo por tipo, mesmo com muitos quadros vazios',()=>{
 const project=album();project.cover.color='#ffffff';
 project.spreads=[...project.spreads,...Array.from({length:25},()=>createSpread('dupla'))];
 const groups=issueGroups(checkAlbum(project));
 assert.deepEqual(groups.map(g=>g.kind),['blank-cover','empty-spread']);
 assert.equal(groups[1].issues.length,25);
});
