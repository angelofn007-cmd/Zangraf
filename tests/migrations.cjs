const test=require('node:test'),assert=require('node:assert/strict');

/** Conexão simulada: guarda as consultas e responde ao que as migrações perguntam. */
function fakeClient({applied=[]}={}){
 const names=new Set(applied);const log=[];
 return {log,names,async query(sql,params){
  log.push(sql);
  if(/^SELECT name FROM zangraf_migrations/.test(sql))return {rows:[...names].map(name=>({name}))};
  if(/^INSERT INTO zangraf_migrations/.test(sql))names.add(params[0]);
  return {rows:[]};
 }};
}
const isFileStatement=sql=>!/zangraf_migrations/.test(sql);

test('Separa instruções sem cortar ; dentro de textos, nomes e comentários',async()=>{
 const {splitStatements}=await import('../scripts/migrations.mjs');
 const parts=splitStatements("-- comentário; com ponto e vírgula\nCREATE TABLE a (x INT COMMENT 'um; dois');\nINSERT INTO `b;c` VALUES('it''s; ok','barra \\\\; e \\' aspas');\n\n");
 assert.deepEqual(parts,["CREATE TABLE a (x INT COMMENT 'um; dois')","INSERT INTO `b;c` VALUES('it''s; ok','barra \\\\; e \\' aspas')"]);
});

test('Banco novo roda todas as migrações e registra cada uma',async()=>{
 const {applyMigrations,migrationFiles}=await import('../scripts/migrations.mjs');
 const client=fakeClient();
 await applyMigrations(client,()=>{});
 assert.deepEqual([...client.names].sort(),await migrationFiles());
 assert.ok(client.log.filter(isFileStatement).length>20);
});

test('Migração já registrada não roda de novo',async()=>{
 const {applyMigrations,migrationFiles}=await import('../scripts/migrations.mjs');
 const client=fakeClient({applied:await migrationFiles()});
 await applyMigrations(client,()=>{});
 assert.equal(client.log.filter(isFileStatement).length,0);
});

test('Arquivos de database/mysql não usam sintaxe do PostgreSQL',async()=>{
 const {migrationFiles}=await import('../scripts/migrations.mjs');
 const fs=require('node:fs'),path=require('node:path');
 for(const name of await migrationFiles()){
  const sql=fs.readFileSync(path.join(__dirname,'../database/mysql',name),'utf8');
  assert.doesNotMatch(sql,/ON CONFLICT|RETURNING|::jsonb|timestamptz|bigserial/i,name);
 }
});
