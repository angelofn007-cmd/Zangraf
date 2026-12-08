const test=require('node:test'),assert=require('node:assert/strict'),load=require('./load-ts.cjs');
const {products,usesSinglePhoto,usesDiagrammer,isPersonalizable}=load('src/lib/products.ts');
const {parseProduct}=load('src/lib/product-validation.ts');
const {expectedPrintFiles,canonicalSelection}=load('src/lib/order-rules.ts');
const p=load('src/lib/layout-projects.ts');
const {physicalPrintDimensions,validatePhysicalPrintSpec}=load('src/lib/print-rules.ts');
const {pageLabel}=load('src/lib/album-check.ts');
const m=load('src/lib/server/producao/mappers.ts');

const quadrada=products.find(x=>x.id==='bolacha-quadrada-10x10');
const redonda=products.find(x=>x.id==='bolacha-redonda-10x10');
const config={size:'10 × 10 cm',sheets:'',cover:'',finish:''};

test('Bolachas abrem no diagramador como foto única; a redonda com corte redondo',()=>{
 for(const b of [quadrada,redonda]){assert.equal(usesSinglePhoto(b),true);assert.equal(usesDiagrammer(b),true);assert.equal(isPersonalizable(b),true);assert.deepEqual(b.printSizes,[{label:'10 × 10 cm',widthMm:100,heightMm:100,bleedMm:0,dpi:300}]);}
 assert.equal(quadrada.photoShape,undefined);assert.equal(redonda.photoShape,'round');
 // Álbuns continuam como antes; acessório comum não abre o diagramador.
 const album=products.find(x=>x.id==='album-24x34-antirrisco');assert.equal(usesSinglePhoto(album),false);assert.equal(usesDiagrammer(album),true);
 assert.equal(usesDiagrammer({kind:'accessory',personalizable:true}),false);
});

test('Foto única gera 1 JPG no tamanho do SAX (1181 × 1181 px) e nenhuma capa',()=>{
 const model=p.singlePhotoModel(redonda,redonda.printSizes[0]);
 assert.equal(model.page.widthMm,50);assert.equal(model.page.single,'round');assert.equal(model.coverMode,'none');assert.equal(model.insideMode,'spread');assert.equal(model.sheets,1);
 assert.deepEqual(canonicalSelection(redonda,config),config);
 assert.deepEqual(expectedPrintFiles(redonda,config,model),[{filename:'Lâminas/001.jpg',width:1181,height:1181,dpi:300}]);
 assert.deepEqual(physicalPrintDimensions(model.page,true),{width:1181,height:1181});
 // Sem projeto, ou com medida/formato diferente, o pedido não passa.
 assert.throws(()=>expectedPrintFiles(redonda,config,undefined),/diagramador/);
 assert.throws(()=>expectedPrintFiles(redonda,config,{...model,page:{...model.page,widthMm:60}}),/medida/);
 assert.throws(()=>expectedPrintFiles(redonda,config,p.singlePhotoModel(quadrada,quadrada.printSizes[0])),/medida/);
 assert.throws(()=>expectedPrintFiles(redonda,config,{...model,coverMode:'wrap'}),/medida/);
});

test('Projeto de foto única: uma área, sem capa; valida sem exigir lâminas nem sangria de 3 mm',()=>{
 const model=p.singlePhotoModel(quadrada,quadrada.printSizes[0]);
 const project={...p.createProject(),cartItemId:'item-1',productId:quadrada.id,configuration:config,printSpec:{...model.page},productionModel:model,spreads:[p.createSpread('inteira')]};
 assert.equal(p.isSinglePhotoProject(project),true);
 assert.deepEqual(p.projectPageIndices(project),[0]);
 assert.equal(p.validateProjectForPrint(project),project.printSpec);
 assert.throws(()=>p.validateProjectForPrint({...project,spreads:[p.createSpread('inteira'),p.createSpread('inteira')]}),/uma foto/);
 assert.equal(pageLabel(project,0),'Sua foto');
 // Álbum comum continua exigindo a sangria e a quantidade de lâminas.
 assert.equal(p.isSinglePhotoProject(p.createProject()),false);
 assert.throws(()=>validatePhysicalPrintSpec({widthMm:50,heightMm:100,bleedMm:0,dpi:300}));
 assert.throws(()=>validatePhysicalPrintSpec({widthMm:50,heightMm:100,bleedMm:0,dpi:300,single:'oval'}));
});

test('Admin: foto única só em acessório/estojo, com medida obrigatória entre 2 e 100 cm',()=>{
 const base={id:'quadro-15x20',name:'Quadro 15 × 20',category:'Acessórios',description:'Quadro com foto.',color:'#2b2b2b',kind:'accessory',options:{sizes:['15 × 20 cm'],sheets:[],covers:[],finishes:[]}};
 const ok=parseProduct({...base,singlePhoto:true,photoShape:'square',printSizes:[{label:'15 × 20 cm',widthMm:150,heightMm:200,bleedMm:2,dpi:300}]});
 assert.equal(ok.singlePhoto,true);assert.equal(ok.photoShape,undefined);assert.equal(ok.printSizes[0].bleedMm,2);
 assert.throws(()=>parseProduct({...base,singlePhoto:true}),/medida/);
 assert.throws(()=>parseProduct({...base,singlePhoto:true,printSizes:[{label:'1 × 1 cm',widthMm:10,heightMm:10,bleedMm:0,dpi:300}]}),/20 e 1000/);
 assert.throws(()=>parseProduct({...base,singlePhoto:true,printSizes:[{label:'15 × 20 cm',widthMm:150,heightMm:200,bleedMm:8,dpi:300}]}),/sangria/);
 assert.throws(()=>parseProduct({...base,kind:'album',options:{sizes:['30 × 30 cm'],sheets:['15 lâminas'],covers:['PS'],finishes:[]},singlePhoto:true}),/Álbuns/);
 // Sem a marcação, acessório com medida continua seguindo a regra antiga (sangria de 3 mm).
 assert.throws(()=>parseProduct({...base,printSizes:[{label:'15 × 20 cm',widthMm:150,heightMm:200,bleedMm:0,dpi:300}]}),/sangria/);
 // A marcação de redondo é guardada só com a foto única.
 assert.equal(parseProduct({...base,singlePhoto:true,photoShape:'round',printSizes:[{label:'15 × 20 cm',widthMm:150,heightMm:200,bleedMm:0,dpi:300}]}).photoShape,'round');
 assert.equal(parseProduct({...base,photoShape:'round'}).photoShape,undefined);
});

test('OS e FTP: a bolacha usa o código do acessório (2830) como item do arquivo',()=>{
 const maps=[{siteProductId:'bolacha-redonda-10x10',tipo:'acessorio',slots:[{parte:'componente',ordem:1,rotulo:'Código do acessório',codigo:2830}]}];
 const item={id:'i1',productId:'bolacha-redonda-10x10',quantity:3,product:{id:'bolacha-redonda-10x10',name:'Bolacha 10 × 10 redonda',kind:'accessory'},configuration:config};
 assert.equal(m.laminaCodeFor(maps,item),2830);
 const body=m.orderToOsBody({id:'11111111-2222-3333-4444-555555555555',items:[item]},maps,7);
 assert.deepEqual(body.produtos,[{codigo:2830,quantidade:3}]);
});
