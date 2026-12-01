const fs=require('node:fs');
if(fs.existsSync('.env.local'))process.loadEnvFile('.env.local');
if(!process.env.DATABASE_URL)throw new Error('DATABASE_URL não configurada.');
// Mesmas regras da publicação (scripts/prepare-db.mjs): cada migração de database/mysql roda uma única vez.
// Rode antes "pnpm db:auth" para criar as tabelas de login (user, session...).
(async()=>{
 const {createMysqlPool,wrapMysqlPool}=await import('../src/lib/mysql-query.mjs');
 const {applyMigrations}=await import('./migrations.mjs');
 const {ensureBlankSaxCodes}=await import('./sax-seed.mjs');
 const db=wrapMysqlPool(createMysqlPool(process.env.DATABASE_URL));const client=await db.connect();
 try{
  await client.query("SELECT GET_LOCK('zangraf-schema-preparation',120)");
  try{await applyMigrations(client);await ensureBlankSaxCodes(client);}finally{await client.query("DO RELEASE_LOCK('zangraf-schema-preparation')");}
  console.log('Estrutura e catálogo preparados.');
 }finally{client.release();await db.end();}
})().catch(error=>{console.error('Falha ao preparar o banco: '+(error.code||'')+' '+(error.sqlMessage||'verifique a conexão e as tabelas de login.'));process.exitCode=1;});
