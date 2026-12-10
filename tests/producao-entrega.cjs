const test=require('node:test'),assert=require('node:assert/strict'),load=require('./load-ts.cjs');
const f=load('src/lib/server/producao/ftp-config.ts');
const c=load('src/lib/cover-production.ts');
const base={PRODUCAO_FTP_HOST:'ftp.zangraf.com.br',PRODUCAO_FTP_USUARIO:'site',PRODUCAO_FTP_SENHA:'segredo'};

test('FTP: desligado sem endereço, usuário ou senha; padrões seguros',()=>{
 assert.equal(f.parseFtpConfig({}),null);
 assert.equal(f.parseFtpConfig({...base,PRODUCAO_FTP_SENHA:''}),null);
 const cfg=f.parseFtpConfig(base);
 assert.deepEqual({port:cfg.port,security:cfg.security,folder:cfg.folderTemplate,tipo:cfg.tipo,register:cfg.register},{port:21,security:'explicita',folder:'{os}',tipo:'P',register:false});
 assert.equal(f.parseFtpConfig({...base,PRODUCAO_FTP_SEGURANCA:'Implícita'}).security,'implicita');
 assert.equal(f.parseFtpConfig({...base,PRODUCAO_FTP_SEGURANCA:'talvez'}),null,'segurança desconhecida não liga');
 assert.equal(f.parseFtpConfig({...base,PRODUCAO_FTP_PORTA:'99999'}),null);
 assert.equal(f.parseFtpConfig({...base,PRODUCAO_FTP_PASTA:'../{os}'}),null,'pasta não sobe diretórios');
 assert.equal(f.parseFtpConfig({...base,PRODUCAO_FTP_REGISTRAR:'sim'}).register,true,'registro no /upload_ftp só quando pedido');
 assert.equal(f.parseFtpConfig({...base,PRODUCAO_FTP_HOST:'ftp.x.com/../'}),null);
});

test('FTP: descrição para o admin nunca mostra usuário nem senha',()=>{
 const text=JSON.stringify(f.describeFtpConfig(f.parseFtpConfig(base)));
 assert.ok(!text.includes('segredo')&&!text.includes('"site"'));
});

test('Envio automático e limpeza ligados por padrão; "nao" desliga',()=>{
 assert.equal(f.autoDeliveryEnabled({}),true);assert.equal(f.autoDeliveryEnabled({PRODUCAO_ENVIO_AUTOMATICO:'não'}),false);
 assert.equal(f.deleteTemporaryEnabled({}),true);assert.equal(f.deleteTemporaryEnabled({PRODUCAO_APAGAR_TEMPORARIOS:'nao'}),false);
});

test('Pasta do pedido no FTP: o número da OS, sem acentos nem barras',()=>{
 assert.equal(f.buildFtpFolder('{os}',{os:127692,pedido:'ABCD1234'}),'/127692');
 assert.equal(f.buildFtpFolder('site/{os}',{os:9,pedido:'x'}),'/site/9');
 assert.equal(f.buildFtpFolder('{pedido}',{os:9,pedido:'Á/b'}),'/A-b');
 assert.throws(()=>f.buildFtpFolder('{os}/{item}',{os:9,pedido:'x'}),/não existe/);
});

test('Pasta do tamanho: "24 × 34 cm" vira "24x34"',()=>{
 assert.equal(f.sizeFolderName('24 × 34 cm'),'24x34');
 assert.equal(f.sizeFolderName('30 × 22 cm'),'30x22');
 assert.equal(f.sizeFolderName('20x30'),'20x30');
 for(const bad of [undefined,'','grande','24 × 34 × 2'])assert.throws(()=>f.sizeFolderName(bad),/formato/,String(bad));
});

test('Estrutura da XKey: CAPA/<miolo>.jpg e MIOLO/<miolo>/<lâmina>.jpg; nada fora da regra',()=>{
 assert.deepEqual(f.productionPath('Capa/capa-inteira.jpg','24x34',1),{folder:'24x34/CAPA',name:'001.jpg'});
 assert.deepEqual(f.productionPath('Capa/capa-frente.jpg','24x34',12),{folder:'24x34/CAPA',name:'012.jpg'});
 assert.deepEqual(f.productionPath('Lâminas/001.jpg','24x34',1),{folder:'24x34/MIOLO/001',name:'001.jpg'});
 assert.deepEqual(f.productionPath('Lâminas/25.jpg','30x22',3),{folder:'30x22/MIOLO/003',name:'025.jpg'});
 for(const bad of ['Capa/capa-verso.jpg','Páginas/001.jpg','Lâminas/000.jpg','../x.jpg'])assert.throws(()=>f.productionPath(bad,'24x34',1),/regra/,bad);
 assert.throws(()=>f.productionPath('Lâminas/001.jpg','24x34',0),/miolo/);
});

test('Miolos: numerados por tamanho; quantidade 2 ocupa dois números (a OS pede lâminas e capa de cada cópia)',()=>{
 // print da OS de 10/12: 2 álbuns 24x34 de 10 lâminas = 20 lâminas e 2 capas → MIOLO/001, MIOLO/002, CAPA/001, CAPA/002
 assert.deepEqual(f.mioloNumbers([{size:'24x34',copies:2}]),[[1,2]]);
 assert.deepEqual(f.mioloNumbers([{size:'24x34',copies:1},{size:'30x22',copies:1},{size:'24x34',copies:3}]),[[1],[1],[2,3,4]]);
 assert.deepEqual(f.mioloNumbers([{size:'24x34',copies:0},{size:'24x34',copies:NaN}]),[[1],[2]],'sem quantidade conta 1');
});

test('Regra da produção: 1 JPG de capa e 1 JPG por lâmina aberta',()=>{
 assert.equal(c.productionFormatError({coverMode:'wrap',insideMode:'spread'}),null);
 assert.equal(c.productionFormatError({coverMode:'front',insideMode:'spread'}),null);
 assert.equal(c.productionFormatError({coverMode:'none',insideMode:'spread'}),null);
 assert.match(c.productionFormatError({coverMode:'separate',insideMode:'spread'}),/único JPG de capa/);
 assert.match(c.productionFormatError({insideMode:'spread'}),/único JPG de capa/,'sem tipo de capa = frente e verso separados');
 assert.match(c.productionFormatError({coverMode:'wrap',insideMode:'page'}),/lâmina aberta/);
});

test('Arquivos esperados seguem a regra; modelos fora dela são recusados',()=>{
 const {products}=load('src/lib/products.ts');const {expectedPrintFiles}=load('src/lib/order-rules.ts');const {parsePrintModel,snapshotModel}=load('src/lib/diagrammer-models.ts');
 const source=products.find(p=>p.id==='album-24x34-antirrisco');
 const model=parsePrintModel(require('../src/lib/diagrammer-models-initial.json').find(m=>m.productId===source.id));
 const variant=model.variants.find(v=>v.sheets===15&&v.stock==='800 g');
 const config={size:model.sizeLabel,sheets:'15 lâminas',stock:'800 g',cover:'Anti-Risco',finish:source.options.finishes[0]};
 const snap=snapshotModel(model,variant);
 const files=expectedPrintFiles(source,config,snap);
 assert.equal(files.filter(x=>x.filename.startsWith('Capa/')).length,1);
 assert.equal(files.filter(x=>x.filename.startsWith('Lâminas/')).length,15);
 assert.equal(files[1].width,Math.round((2*240+6)/25.4*300),'lâmina aberta: 2 páginas + sangria');
 assert.throws(()=>expectedPrintFiles(source,config,{...snap,coverMode:'separate'}),/único JPG de capa/);
 assert.throws(()=>expectedPrintFiles(source,config,{...snap,insideMode:'page'}),/lâmina aberta/);
 assert.throws(()=>expectedPrintFiles(source,config,undefined),/medidas de produção/);
 // Todos os modelos que vêm com o site já seguem a regra.
 for(const m of require('../src/lib/diagrammer-models-initial.json'))assert.equal(c.productionFormatError(m),null,m.name);
});
