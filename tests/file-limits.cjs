const test=require('node:test'),assert=require('node:assert/strict'),load=require('./load-ts.cjs');
const limits=load('src/lib/file-limits.ts'),approval=load('src/lib/approval.ts'),{createQueue}=load('src/lib/server/image-queue.ts');
test('Cada cliente cabe com 10 álbuns máximos, todos os JPGs no limite',()=>{
 assert.ok(limits.USER_BUDGET_BYTES>=10*limits.MAX_FILES_PER_ALBUM*limits.MAX_FILE_BYTES);
 assert.equal(limits.MAX_FILES_PER_ORDER,620);
});
test('Teto geral: padrão, variável e valor inválido',()=>{
 const gb=1024**3;
 assert.equal(limits.storeBudgetBytes({}),2000*gb);
 assert.equal(limits.storeBudgetBytes({ARQUIVOS_LIMITE_GB:'500'}),500*gb);
 for(const v of ['','abc','0','-5'])assert.equal(limits.storeBudgetBytes({ARQUIVOS_LIMITE_GB:v}),2000*gb);
});
test('Prévias de aprovação: 10 projetos completos, publicados e pendentes, cabem por cliente',()=>{
 assert.ok(approval.APPROVAL_USER_BUDGET_BYTES>=10*2*approval.MAX_APPROVAL_PAGES*approval.MAX_PREVIEW_BYTES);
});
test('Fila nunca passa do limite, termina tudo e sobrevive a erros',async()=>{
 const run=createQueue(3);let now=0,max=0;
 const results=await Promise.allSettled(Array.from({length:40},(_,i)=>run(async()=>{now++;max=Math.max(max,now);await new Promise(r=>setTimeout(r,2));now--;if(i%5===0)throw new Error('x');return i;})));
 assert.equal(max,3);assert.equal(results.filter(r=>r.status==='fulfilled').length,32);
 assert.equal(await run(async()=>'ok'),'ok');
});
test('Conexões do banco: 5 por padrão e DATABASE_CONEXOES no servidor próprio',async()=>{
 const {mysqlPoolOptions}=await import('../src/lib/mysql-query.mjs');const old=process.env.DATABASE_CONEXOES;
 try{delete process.env.DATABASE_CONEXOES;assert.equal(mysqlPoolOptions('mysql://a:b@h/d').connectionLimit,5);
 process.env.DATABASE_CONEXOES='30';assert.equal(mysqlPoolOptions('mysql://a:b@h/d').connectionLimit,30);
 process.env.DATABASE_CONEXOES='9999';assert.equal(mysqlPoolOptions('mysql://a:b@h/d').connectionLimit,5);}
 finally{if(old===undefined)delete process.env.DATABASE_CONEXOES;else process.env.DATABASE_CONEXOES=old;}
});
