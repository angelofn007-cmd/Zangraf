const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const load=require('./load-ts.cjs');
const notice=load('src/lib/personalized-notice.ts');

test('Só aceita a caixa marcada (true de verdade) e na versão atual',()=>{
 const version=notice.PERSONALIZED_NOTICE_VERSION;
 assert.equal(notice.personalizedNoticeError({accepted:true,version}),null);
 for(const bad of [undefined,null,'',{}, {accepted:false,version},{accepted:'true',version},{accepted:1,version}])assert.match(notice.personalizedNoticeError(bad),/Marque a caixa/);
 assert.match(notice.personalizedNoticeError({accepted:true,version:'antiga'}),/atualizado/);
});
test('O aviso não nega reembolso nem arrependimento',()=>{
 const text=notice.personalizedNoticeText();
 assert.match(text,/Código de Defesa do Consumidor/);assert.match(text,/arrependimento/);
 assert.doesNotMatch(text,/não (será|serão|haverá|há|aceitamos|fazemos).{0,30}(reembols|devolu|troc)/i);
});
test('O leitor de rostos não guarda o endereço de estatísticas do Google',()=>{
 const walk=dir=>fs.readdirSync(dir,{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(path.join(dir,e.name)):[path.join(dir,e.name)]);
 for(const file of walk('public/vendor'))assert.ok(!/odml\.pa\.googleapis|https?:\/\/[a-z.]*googleapis\.com/.test(fs.readFileSync(file,'latin1')),file);
});
