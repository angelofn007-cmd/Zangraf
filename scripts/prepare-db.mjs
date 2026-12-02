import {betterAuth} from 'better-auth';
import {getMigrations} from 'better-auth/db/migration';
import {createMysqlPool, wrapMysqlPool} from '../src/lib/mysql-query.mjs';
import {applyMigrations} from './migrations.mjs';
import {applySaxCodeDefaults, ensureBlankSaxCodes} from './sax-seed.mjs';

// Executado somente pelo processo de implantação, nunca em uma rota pública.
async function prepare() {
  if (!process.env.DATABASE_URL) {
    console.log('Banco não configurado; preparação ignorada.');
    return;
  }
  if (!process.env.BETTER_AUTH_SECRET || process.env.BETTER_AUTH_SECRET.length < 32 || !process.env.BETTER_AUTH_URL) throw new Error('Configuração de autenticação incompleta.');
  const pool = createMysqlPool(process.env.DATABASE_URL, {connectionLimit: 4, connectTimeout: 15_000});
  const db = wrapMysqlPool(pool);
  const client = await db.connect();
  let locked = false;
  try {
    // Trava de nome na conexão: duas publicações ao mesmo tempo não preparam o banco juntas.
    const lock = await client.query("SELECT GET_LOCK('zangraf-schema-preparation',120) AS ok");
    if (Number(lock.rows[0]?.ok) !== 1) throw new Error('Outra publicação está preparando o banco. Tente de novo.');
    locked = true;
    const options = {
      appName:'Zangraf', database:pool, secret:process.env.BETTER_AUTH_SECRET, baseURL:process.env.BETTER_AUTH_URL,
      emailAndPassword:{enabled:true,minPasswordLength:12,maxPasswordLength:128},
      rateLimit:{enabled:true,storage:'database'}, logger:{disabled:true},
    };
    const migration = await getMigrations(options);
    if (migration.schemaProblems.length) throw new Error('Há conflitos na estrutura da autenticação. Revise as migrações antes de continuar.');
    await migration.runMigrations();
    // Cada arquivo de database/mysql/ roda uma única vez (registro em zangraf_migrations).
    // 002-catalogo.sql traz o catálogo e os modelos oficiais do diagramador.
    await applyMigrations(client);
    await ensureBlankSaxCodes(client);
    await applySaxCodeDefaults(client);
    console.log('Estrutura de autenticação e administração preparada.');
    const email = process.env.ADMIN_BOOTSTRAP_EMAIL?.trim().toLowerCase();
    const password = process.env.ADMIN_BOOTSTRAP_PASSWORD;
    if (Boolean(email) !== Boolean(password)) throw new Error('Forneça as duas variáveis transitórias do primeiro administrador.');
    if (!email || !password) return;
    if (password.length < 12 || password.length > 128 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Dados iniciais de administração inválidos.');
    await client.query('BEGIN');
    try {
      await client.query("SELECT GET_LOCK('zangraf-admin-membership',10)");
      const count = await client.query('SELECT COUNT(*) AS count FROM zangraf_admins');
      if (count.rows[0].count > 0) {
        await client.query('COMMIT');
        console.log('Administração já possui um responsável. Inicialização ignorada.');
        return;
      }
      const existing = await client.query('SELECT id FROM `user` WHERE lower(email)=$1',[email]);
      if (existing.rowCount) throw new Error('A conta inicial já existe. Nenhum acesso foi concedido automaticamente; use o procedimento de bootstrap com identificação da conta.');
      const auth = betterAuth(options);
      const result = await auth.api.signUpEmail({body:{name:'Administração Zangraf',email,password}});
      const created = await client.query('SELECT id FROM `user` WHERE id=$1 AND lower(email)=$2',[result.user.id,email]);
      if (created.rowCount !== 1) throw new Error('A conta inicial não pôde ser confirmada.');
      await client.query('UPDATE `user` SET emailVerified=true,updatedAt=now(3) WHERE id=$1',[result.user.id]);
      await client.query('INSERT INTO zangraf_admins(user_id) VALUES($1)',[result.user.id]);
      await client.query("INSERT INTO zangraf_admin_audit(user_id,action,target_id) VALUES($1,'bootstrap-admin',$1)",[result.user.id]);
      await client.query('DELETE FROM session WHERE userId=$1',[result.user.id]);
      await client.query('COMMIT');
      console.log('Primeiro administrador criado e autorizado. Remova as variáveis transitórias de inicialização.');
    } catch (error) { await client.query('ROLLBACK'); throw error; }
  } finally {
    try {
      await client.query('ROLLBACK');
      if (locked) await client.query("DO RELEASE_LOCK('zangraf-schema-preparation')");
    }finally{client.release();await db.end();}
  }
}
try { await prepare(); } catch (error) {
  // O erro do driver pode conter dados de conexão. Não o envie aos logs de implantação.
  const safe = [
    'Configuração de autenticação incompleta.',
    'Há conflitos na estrutura da autenticação. Revise as migrações antes de continuar.',
    'Forneça as duas variáveis transitórias do primeiro administrador.',
    'Dados iniciais de administração inválidos.',
    'A conta inicial já existe. Nenhum acesso foi concedido automaticamente; use o procedimento de bootstrap com identificação da conta.',
    'A conta inicial não pôde ser confirmada.',
    'Outra publicação está preparando o banco. Tente de novo.',
  ];
  console.error(safe.includes(error?.message)?error.message:'Falha ao preparar o banco. Confira a conexão e as migrações.');
  process.exitCode=1;
}
