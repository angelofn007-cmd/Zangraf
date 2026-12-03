const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const load=require('./load-ts.cjs');
const {parsePrintModel}=load('src/lib/diagrammer-models.ts');
const {coverMarginDescription,productionFormatError}=load('src/lib/cover-production.ts');
const models=require('../src/lib/diagrammer-models-initial.json').filter(m=>/-ps$/.test(m.productId)).map(parsePrintModel);
// Medidas totais do SAX: lâmina aberta com sangria e capa.
const SAX={'22x30':[446,306,208,305],'24x24':[486,246,227,245],'24x30':[486,306,228,305],'24x34':[486,346,228,345],'30x22':[606,226,288,225],'30x30':[606,306,288,305],'30x40':[606,406,288,405],'34x24':[686,246,328,245]};
test('Os 8 álbuns PS têm modelo com as medidas do SAX, sangria de 3 mm e dobra de 15 mm à direita',()=>{
 assert.equal(models.length,8);
 for(const m of models){
  const [lw,lh,cw,ch]=SAX[m.productId.slice(6,11)];
  assert.deepEqual(m.coverMargins,{topMm:0,rightMm:15,bottomMm:0,leftMm:0});assert.equal(m.coverMode,'front');assert.equal(productionFormatError(m),null);assert.equal(m.variants.length,22);
  for(const v of m.variants){assert.equal(v.page.bleedMm,3);assert.deepEqual([v.page.widthMm*2+6,v.page.heightMm+6],[lw,lh]);assert.deepEqual([v.front.widthMm,v.front.heightMm,v.front.bleedMm],[cw,ch,0]);}
 }
 assert.match(coverMarginDescription(models[0].coverMargins),/1,5 cm à direita/);
});
test('A migração cria só os 5 que faltavam',()=>{
 const sql=fs.readFileSync('database/mysql/009-modelos-ps.sql','utf8');
 const found=[...sql.matchAll(/SELECT 'diagrammer-model:[^']+','(\{.*?\})' FROM DUAL/g)].map(m=>parsePrintModel(JSON.parse(m[1])));
 assert.equal(found.length,5);for(const m of found)assert.deepEqual(m,models.find(x=>x.id===m.id));
});
