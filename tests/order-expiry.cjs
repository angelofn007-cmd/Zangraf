const test=require('node:test'),assert=require('node:assert/strict'),load=require('./load-ts.cjs');
const e=load('src/lib/server/order-expiry.ts'),{UNPAID_DAYS,payUntil}=load('src/lib/order-expiry.ts');
const id='b1b2c3d4-0000-0000-0000-000000000000';
function fake({stillUnpaid=true}={}){
 const log=[];
 const query=async(sql,params)=>{log.push({sql,params});
  if(/FOR UPDATE/.test(sql))return {rows:stillUnpaid?[{id}]:[],rowCount:stillUnpaid?1:0};
  if(/^SELECT o\.id/.test(sql))return {rows:[{id}],rowCount:1};
  return {rows:[],rowCount:1};};
 globalThis.__zangrafDatabase={query,connect:async()=>({query,release(){}})};return log;
}
const writes=log=>log.filter(q=>/^(UPDATE|INSERT|DELETE)/.test(q.sql));
test('Prazo de pagamento: 7 dias depois do pedido',()=>{
 assert.equal(UNPAID_DAYS,7);
 assert.equal(payUntil('2026-12-01T12:00:00Z').toISOString(),'2026-12-08T12:00:00.000Z');
});
test('Pedido não pago em 7 dias é cancelado, com registro no histórico',async()=>{
 const log=fake();
 assert.deepEqual(await e.expireUnpaidOrders(),{expired:1});
 const sql=log.map(q=>q.sql).join('\n');
 assert.match(sql,/INTERVAL 7 DAY/);
 assert.match(sql,/NOT EXISTS \(SELECT 1 FROM zangraf_receipts/,'nunca cancela pedido com recebimento');
 assert.match(sql,/sax_os IS NULL/,'nunca cancela pedido com OS');
 assert.match(sql,/zangraf_cielo_payments p WHERE p\.order_id=o\.id AND p\.created_at > now\(3\) - INTERVAL 1 DAY/,'espera o Pix ou cartão em confirmação');
 assert.ok(writes(log).some(q=>/SET status='cancelled'/.test(q.sql)));
 assert.ok(writes(log).some(q=>q.params?.some?.(p=>/não foi pago em 7 dias/.test(String(p)))));
});
test('Pagamento que chegou na hora: confere de novo e não cancela',async()=>{
 const log=fake({stillUnpaid:false});
 assert.deepEqual(await e.expireUnpaidOrders(),{expired:0});
 assert.equal(writes(log).length,0);
});
test('Simulação só conta',async()=>{
 const log=fake();
 assert.deepEqual(await e.expireUnpaidOrders({simulate:true}),{expired:1});
 assert.equal(writes(log).length,0);
});
