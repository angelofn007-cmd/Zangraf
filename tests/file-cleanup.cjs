const test=require('node:test'),assert=require('node:assert/strict'),load=require('./load-ts.cjs');
const c=load('src/lib/server/file-cleanup.ts'),{cronAuthorized}=load('src/lib/server/cron-auth.ts'),d=load('src/lib/server/producao/delivery.ts');
const id='a1b2c3d4-0000-0000-0000-000000000000';
Object.assign(process.env,{R2_ACCOUNT_ID:'a'.repeat(32),R2_ACCESS_KEY_ID:'k',R2_SECRET_ACCESS_KEY:'s',R2_BUCKET:'teste-bucket'});
function fake({files=[],stillDraft=true}={}){
 const log=[];
 const query=async(sql,params)=>{log.push({sql,params});
  if(/FOR UPDATE/.test(sql))return {rows:stillDraft?[{id}]:[],rowCount:stillDraft?1:0};
  if(/^SELECT o\.id/.test(sql))return {rows:[{id}],rowCount:1};
  if(/^SELECT f\.id/.test(sql))return {rows:files,rowCount:files.length};
  return {rows:[],rowCount:1};};
 globalThis.__zangrafDatabase={query,connect:async()=>({query,release(){}})};return log;
}
const writes=log=>log.filter(q=>/^(UPDATE|INSERT|DELETE)/.test(q.sql));
async function withR2(status,run){const old=globalThis.fetch,calls=[];globalThis.fetch=async(url,o)=>{calls.push([o.method,String(url)]);return new Response(null,{status});};try{await run(calls);}finally{globalThis.fetch=old;}}
test('Simulação conta e não muda nada',()=>withR2(204,async calls=>{
 const log=fake({files:[{id:'f',order_id:id,pathname:`orders/${id}/f.jpg`}]});
 assert.deepEqual(await c.cleanupFiles({simulate:true}),{cancelled:1,files:1,failed:0,simulated:true});
 assert.equal(writes(log).length,0);assert.equal(calls.length,0);
}));
test('Cancela o rascunho, apaga o arquivo e marca como apagado',()=>withR2(204,async calls=>{
 const log=fake({files:[{id:'f',order_id:id,pathname:`orders/${id}/f.jpg`}]});
 const r=await c.cleanupFiles();assert.deepEqual([r.cancelled,r.files,r.failed],[1,1,0]);
 assert.equal(calls.length,1);assert.equal(calls[0][0],'DELETE');assert.ok(log.some(q=>/SET blob_deleted_at/.test(q.sql)&&q.params[0]==='f'));
}));
test('Cliente voltou durante a limpeza: o pedido não é cancelado',()=>withR2(204,async()=>{
 const log=fake({stillDraft:false});assert.equal((await c.cleanupFiles()).cancelled,0);assert.equal(writes(log).length,0);
}));
test('Caminho fora da pasta do pedido nunca é apagado',()=>withR2(204,async calls=>{
 fake({files:[{id:'f',order_id:id,pathname:'catalogo-publico/x.webp'}]});
 const r=await c.cleanupFiles();assert.equal(r.failed,1);assert.equal(calls.length,0);
}));
test('Falha no armazenamento: não marca como apagado',()=>withR2(500,async()=>{
 const log=fake({files:[{id:'f',order_id:id,pathname:`orders/${id}/f.jpg`}]});
 const r=await c.cleanupFiles();assert.equal(r.failed,1);assert.ok(!log.some(q=>/SET blob_deleted_at/.test(q.sql)));
}));
test('Consultas protegem pedidos pagos, com OS ou já entregues',async()=>{
 const log=fake();await c.cleanupFiles({simulate:true});
 const [draft,file]=log.map(q=>q.sql);
 assert.match(draft,/o\.status='draft'/);assert.match(draft,/NOT EXISTS \(SELECT 1 FROM zangraf_receipts/);
 assert.match(file,/o\.status='cancelled'/);for(const p of [/sax_os IS NULL/,/delivered_at IS NULL/,/zangraf_receipts/])assert.match(file,p);
});
test('Limpeza desliga com "nao" e tarefa exige a senha',()=>{
 assert.equal(c.cleanupEnabled({}),true);assert.equal(c.cleanupEnabled({LIMPEZA_ARQUIVOS:'não'}),false);assert.equal(c.cleanupEnabled({LIMPEZA_ARQUIVOS:'nao'}),false);
 const old=process.env.CRON_SECRET,req=a=>new Request('http://x',{headers:a?{authorization:a}:{}});
 try{delete process.env.CRON_SECRET;assert.equal(cronAuthorized(req('Bearer ')),false);
 process.env.CRON_SECRET='x'.repeat(32);assert.equal(cronAuthorized(req('Bearer '+'x'.repeat(32))),true);assert.equal(cronAuthorized(req('Bearer y')),false);}
 finally{if(old===undefined)delete process.env.CRON_SECRET;else process.env.CRON_SECRET=old;}
});
test('Envio à produção: parcial continua logo; erro espera',async()=>{
 const log=fake();await d.pendingDeliveries(5);
 assert.match(log[0].sql,/IN \('parcial','enviando'\)/);assert.match(log[0].sql,/'erro' AND delivery_at < now\(3\) - INTERVAL 20 HOUR/);
});
