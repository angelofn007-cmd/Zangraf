const fs=require('node:fs');const {Pool}=require('pg');
if(fs.existsSync('.env.local'))process.loadEnvFile('.env.local');
if(!process.env.DATABASE_URL)throw new Error('DATABASE_URL não configurada.');
const pool=new Pool({connectionString:process.env.DATABASE_URL});
// Mesmas regras da publicação (scripts/prepare-db.mjs): cada migração roda uma única vez.
(async()=>{const client=await pool.connect();try{
  const {applyMigrations}=await import('./migrations.mjs');
  await client.query("SELECT pg_advisory_lock(hashtext('zangraf-schema-preparation'))");
  try{await applyMigrations(client);}finally{await client.query("SELECT pg_advisory_unlock(hashtext('zangraf-schema-preparation'))");}
  console.log('Estrutura preparada. Cadastre o catálogo pela administração.');
}finally{client.release();await pool.end();}})().catch(()=>{console.error('Falha ao preparar o banco. Verifique conexão e migração de autenticação.');process.exitCode=1;});
