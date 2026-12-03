const test=require('node:test'),assert=require('node:assert/strict');
const load=require('./load-ts.cjs');
const v=load('src/lib/product-map-view.ts');
const map=(over={})=>({laminaCodigo:1,capaCodigo:2,estojoCodigo:null,checkedAt:'2026-12-03',slots:[{codigo:1},{codigo:2}],snapshot:{checks:{lamina:{ok:true,issues:[]},capa:{ok:true,issues:[]}}},...over});

test('Tamanho vem do produto ou do nome',()=>{
 assert.equal(v.productSize({name:'Estojo para álbum 24 × 24 cm',kind:'case',size:null}).label,'24 × 24');
 assert.deepEqual(v.productSize({name:'x',kind:'album',size:'30 × 40 cm'}),{w:30,h:40,label:'30 × 40'});
 assert.equal(v.productSize({name:'Brinde',kind:'accessory',size:null}),null);
});
test('Situação: em branco, alerta, a conferir e pronto',()=>{
 assert.deepEqual(v.mapStatuses('album',map()),['pronto']);
 assert.deepEqual(v.mapStatuses('album',undefined),['falta']);
 assert.deepEqual(v.mapStatuses('album',map({checkedAt:null,snapshot:null})),['conferir']);
 assert.deepEqual(v.mapStatuses('album',map({slots:[{codigo:1},{codigo:null}],snapshot:{checks:{lamina:{ok:false,issues:['x']},capa:null}}})),['falta','alerta']);
 assert.deepEqual(v.mapStatuses('album',map({snapshot:{capaCombina:false}})),['alerta']);
});
test('Estojo em branco só falta código; preenchido fica pronto sem conferência',()=>{
 const blank=map({laminaCodigo:null,capaCodigo:null,checkedAt:null,snapshot:null,slots:[{codigo:null},{codigo:null},{codigo:null}]});
 assert.deepEqual(v.mapStatuses('case',blank),['falta']);assert.equal(v.codeCount(blank).blank,3);
 assert.deepEqual(v.mapStatuses('case',{...blank,slots:[{codigo:9}]}),['pronto']);
});
test('Filtros se combinam e a busca aceita 30x40, sem acento e código',()=>{
 const row={id:'album-30x40-acrilico',name:'Álbum 30 × 40 cm · Acrílico',size:'30 × 40',group:'Acrílico',statuses:['conferir'],codes:'2879 2606'};
 const f=o=>({...v.NO_FILTERS,...o});
 for(const search of ['30x40 acrilico','30 x 40','ÁLBUM','2606',''])assert.ok(v.matchesFilters(row,f({search})),search);
 assert.ok(!v.matchesFilters(row,f({search:'vidro'})));
 assert.ok(!v.matchesFilters(row,f({status:'pronto'})));assert.ok(v.matchesFilters(row,f({status:'pronto'}),'status'));
 assert.ok(!v.matchesFilters(row,f({size:'24 × 24'})));assert.ok(v.matchesFilters(row,f({size:'30 × 40',group:'Acrílico',status:'conferir'})));
});
