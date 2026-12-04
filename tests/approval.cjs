const test=require('node:test'),assert=require('node:assert/strict'),load=require('./load-ts.cjs');
const {cleanText,validatePages,canSubmitChanges,canEditNotes,splitRequest,groupRequests,countRequests,encodePhoto,whatsappShareUrl,MAX_APPROVAL_PAGES}=load('src/lib/approval.ts');

test('Limpa textos do cliente: espaços, caracteres de controle e tamanho',()=>{
 assert.equal(cleanText('  Ana \u0007 e   Pedro  ',60),'Ana e Pedro');
 assert.equal(cleanText('a\n\n\n\nb',60),'a\n\nb');
 assert.equal(cleanText('x'.repeat(100),10).length,10);
 assert.equal(cleanText(42,10),'');
});

test('Aceita a lista de lâminas do projeto e recusa listas inválidas',()=>{
 assert.deepEqual(validatePages([{index:-1,label:'Capa'},{index:0,label:'Lâmina 1'},{index:-2,label:'Verso'}]).map(p=>p.index),[-1,0,-2]);
 for(const bad of [[],null,[{index:0,label:''}],[{index:0,label:'a'},{index:0,label:'b'}],[{index:-3,label:'x'}],[{index:1.5,label:'x'}],Array.from({length:MAX_APPROVAL_PAGES+1},(_,i)=>({index:i,label:'x'}))])
  assert.throws(()=>validatePages(bad));
});

test('Ajustes só são enviados com pelo menos um pedido, e nada muda depois da aprovação',()=>{
 assert.equal(canSubmitChanges('waiting',2),true);
 assert.equal(canSubmitChanges('changes',1),true);
 assert.equal(canSubmitChanges('waiting',0),false);
 assert.equal(canSubmitChanges('approved',3),false);
 assert.equal(canSubmitChanges('uploading',3),false);
 assert.equal(canEditNotes('approved'),false);
 assert.equal(canEditNotes('changes'),true);
});

test('Separa a ação do detalhe e agrupa os pedidos por lâmina, na ordem do álbum',()=>{
 assert.deepEqual(splitRequest('Trocar esta foto: com a vovó'),{action:'Trocar esta foto',detail:'com a vovó'});
 assert.deepEqual(splitRequest('Aumentar'),{action:'Aumentar',detail:''});
 assert.deepEqual(splitRequest('Quero mais luz'),{action:'Outro',detail:'Quero mais luz'});
 const c=(id,page,body,version=2)=>({id,version,page,author:'Ana',body,createdAt:'2026-12-04T12:00:00.000Z'});
 const groups=groupRequests({version:2,pages:[{index:-1,label:'Capa',width:1,height:1},{index:0,label:'Lâmina 1',width:2,height:1,photos:[]},{index:1,label:'Lâmina 2',width:2,height:1}],
  comments:[c('a',1,encodePhoto(3)+'Aumentar'),c('b',0,'@like'),c('c',1,encodePhoto(1)+'Trocar esta foto: outra'),c('d',-1,'Mudar a ordem'),c('e',0,'Antigo',1)]});
 assert.deepEqual(groups.map(g=>[g.label,g.position,g.items.map(i=>i.photo)]),[['Capa',0,[null]],['Lâmina 2',2,[1,3]]]);
 assert.equal(countRequests(groups),3);
});

test('Mensagem pronta para o WhatsApp leva o link',()=>{
 const url=whatsappShareUrl('https://zangraf.com/aprovar/abc','Casamento');
 assert.ok(url.startsWith('https://wa.me/?text='));
 assert.match(decodeURIComponent(url),/Casamento.*https:\/\/zangraf\.com\/aprovar\/abc/);
});

{
  const assert = require('node:assert');
  const {parseComment, encodePin, emailShareUrl} = require('./load-ts.cjs')('src/lib/approval.ts');
  assert.deepStrictEqual(parseComment('@like'), {like: true, pin: null, photo: null, text: ''});
  assert.deepStrictEqual(parseComment(encodePin({x: .5, y: .25}) + 'Trocar'), {like: false, pin: {x: .5, y: .25}, photo: null, text: 'Trocar'});
  assert.strictEqual(encodePin({x: 2, y: .1}), '');
  assert.deepStrictEqual(parseComment('Normal'), {like: false, pin: null, photo: null, text: 'Normal'});
  assert.ok(emailShareUrl('https://x/aprovar/abc', 'Ana').startsWith('mailto:?subject='));
  console.log('approval markers ok');
}

test('Pedido aponta a foto numerada (1 a 10) e lâminas levam as fotos numeradas',()=>{
 const {parseComment,encodePhoto,validatePhotos,requestTitle}=load('src/lib/approval.ts');
 assert.deepEqual(parseComment(encodePhoto(3)+'Trocar esta foto: com a vovó'),{like:false,pin:null,photo:3,text:'Trocar esta foto: com a vovó'});
 assert.equal(encodePhoto(11),'');assert.equal(encodePhoto(0),'');assert.equal(encodePhoto('2'),'');
 assert.equal(requestTitle(parseComment('@foto:10 Aumentar')),'Foto 10');
 assert.equal(requestTitle(parseComment('Mudar a ordem')),'Lâmina toda');
 const boxes=validatePhotos([{x:0,y:0,w:.5,h:1},{x:.5,y:0,w:.5,h:1}]);
 assert.deepEqual(boxes.map(b=>b.n),[1,2]);
 assert.deepEqual(validatePhotos([{x:2,y:0,w:1,h:1}]),[]);
 assert.equal(validatePhotos(Array.from({length:14},()=>({x:0,y:0,w:.1,h:.1}))).length,10);
 assert.deepEqual(validatePages([{index:0,label:'Lâmina 1',photos:[{x:0,y:0,w:1,h:1}]}])[0].photos.map(b=>b.n),[1]);
});
