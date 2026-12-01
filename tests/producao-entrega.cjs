const test=require('node:test'),assert=require('node:assert/strict'),load=require('./load-ts.cjs');
const f=load('src/lib/server/producao/ftp-config.ts');
const c=load('src/lib/cover-production.ts');
const base={PRODUCAO_FTP_HOST:'ftp.zangraf.com.br',PRODUCAO_FTP_USUARIO:'site',PRODUCAO_FTP_SENHA:'segredo'};

test('FTP: desligado sem endereço, usuário ou senha; padrões seguros',()=>{
 assert.equal(f.parseFtpConfig({}),null);
 assert.equal(f.parseFtpConfig({...base,PRODUCAO_FTP_SENHA:''}),null);
 const cfg=f.parseFtpConfig(base);
 assert.deepEqual({port:cfg.port,security:cfg.security,folder:cfg.folderTemplate,tipo:cfg.tipo,register:cfg.register},{port:21,security:'explicita',folder:'{os}/{item}/{album}',tipo:'P',register:true});
 assert.equal(f.parseFtpConfig({...base,PRODUCAO_FTP_SEGURANCA:'Implícita'}).security,'implicita');
 assert.equal(f.parseFtpConfig({...base,PRODUCAO_FTP_SEGURANCA:'talvez'}),null,'segurança desconhecida não liga');
 assert.equal(f.parseFtpConfig({...base,PRODUCAO_FTP_PORTA:'99999'}),null);
 assert.equal(f.parseFtpConfig({...base,PRODUCAO_FTP_PASTA:'../{os}'}),null,'pasta não sobe diretórios');
 assert.equal(f.parseFtpConfig({...base,PRODUCAO_FTP_REGISTRAR:'nao'}).register,false);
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

test('Pasta do álbum no FTP: <OS>/<id_item>/<pasta>, sem acentos nem barras',()=>{
 assert.equal(f.buildFtpFolder('{os}/{item}/{album}',{os:123,item:456,pedido:'ABCD1234',n:1,album:'P ABCD1234-1'}),'/123/456/P ABCD1234-1');
 assert.equal(f.buildFtpFolder('{os}/{album}',{os:9,pedido:'x',n:2,album:'Álbum/da Ana'}),'/9/Album-da Ana');
 assert.throws(()=>f.buildFtpFolder('{os}/{item}/{album}',{os:9,item:null,pedido:'x',n:1,album:'a'}),/id_item/);
 assert.equal(f.albumFolderName('a1b2c3d4-0000-0000-0000-000000000000',3),'PA1B2C3D4-3');
});

test('Nome do JPG no FTP: CAPA.jpg e LAMINA01.jpg; nada fora da regra',()=>{
 assert.equal(f.ftpFileName('Capa/capa-inteira.jpg'),'CAPA.jpg');
 assert.equal(f.ftpFileName('Capa/capa-frente.jpg'),'CAPA.jpg');
 assert.equal(f.ftpFileName('Lâminas/001.jpg'),'LAMINA01.jpg');
 assert.equal(f.ftpFileName('Lâminas/120.jpg'),'LAMINA120.jpg');
 for(const bad of ['Capa/capa-verso.jpg','Páginas/001.jpg','Lâminas/000.jpg','../x.jpg'])assert.throws(()=>f.ftpFileName(bad),/regra/,bad);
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
