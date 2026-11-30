const test=require('node:test'),assert=require('node:assert/strict');

/** Cliente pg simulado: guarda as consultas e responde ao que as migrações perguntam. */
function fakeClient({applied=[],tablesExist=false}={}){
 const names=new Set(applied);const log=[];
 return {log,names,async query(sql,params){
  log.push(sql.trim().split('\n')[0].slice(0,60));
  if(/^SELECT name FROM zangraf_migrations/.test(sql))return {rows:[...names].map(name=>({name}))};
  if(/to_regclass/.test(sql))return {rows:[{ready:tablesExist}]};
  if(/^INSERT INTO zangraf_migrations/.test(sql))names.add(params[0]);
  return {rows:[]};
 }};
}

test('Tira BEGIN/COMMIT soltos sem mexer em ON COMMIT DROP',async()=>{
 const {stripTransaction}=await import('../scripts/migrations.mjs');
 const out=stripTransaction('BEGIN;\nCREATE TEMP TABLE x ON COMMIT DROP AS SELECT 1;\nCOMMIT;\n');
 assert.ok(!/^\s*BEGIN;/m.test(out));assert.ok(!/^\s*COMMIT;/m.test(out));assert.match(out,/ON COMMIT DROP/);
});

test('Banco existente marca 001–015 como aplicadas e roda só as novas',async()=>{
 const {applyMigrations,migrationFiles}=await import('../scripts/migrations.mjs');
 const client=fakeClient({tablesExist:true});
 await applyMigrations(client,()=>{});
 const files=await migrationFiles();
 assert.deepEqual([...client.names].sort(),files);
 const ran=client.log.filter(line=>line==='BEGIN').length;
 assert.equal(ran,files.filter(name=>Number.parseInt(name,10)>15).length);
});

test('Migração já registrada não roda de novo',async()=>{
 const {applyMigrations,migrationFiles}=await import('../scripts/migrations.mjs');
 const client=fakeClient({applied:await migrationFiles()});
 await applyMigrations(client,()=>{});
 assert.equal(client.log.filter(line=>line==='BEGIN').length,0);
});

test('Banco novo roda todas as migrações',async()=>{
 const {applyMigrations,migrationFiles}=await import('../scripts/migrations.mjs');
 const client=fakeClient();
 await applyMigrations(client,()=>{});
 assert.equal(client.log.filter(line=>line==='BEGIN').length,(await migrationFiles()).length);
});
