import {readdir, readFile} from 'node:fs/promises';

/**
 * Aplica as migrações de database/*.sql uma única vez cada, em ordem, registrando em zangraf_migrations.
 * Cada arquivo roda numa transação junto com o seu registro: se falhar, nada dele fica aplicado.
 *
 * Bancos que já existiam antes desta tabela (produção) tiveram 001–015 executados pelas publicações
 * anteriores: na primeira execução, se as tabelas principais já existem, esses arquivos são só marcados.
 */
export const BASELINE_LAST = 15;
const DIRECTORY = new URL('../database/', import.meta.url);

/** BEGIN;/COMMIT; soltos nos arquivos antigos: a transação agora é aberta aqui. */
export function stripTransaction(sql) {
  return sql.replace(/^\s*(BEGIN|COMMIT)\s*;\s*$/gim, '');
}

export async function migrationFiles() {
  return (await readdir(DIRECTORY)).filter(name => /^\d+.*\.sql$/.test(name)).sort();
}

/** `client`: conexão pg única (não um pool). `log`: função para mensagens de progresso. */
export async function applyMigrations(client, log = console.log) {
  await client.query('CREATE TABLE IF NOT EXISTS zangraf_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())');
  const files = await migrationFiles();
  const applied = new Set((await client.query('SELECT name FROM zangraf_migrations')).rows.map(row => row.name));
  if (!applied.size) {
    const existing = await client.query("SELECT to_regclass('public.zangraf_products') IS NOT NULL AS ready");
    if (existing.rows[0].ready) {
      const baseline = files.filter(name => Number.parseInt(name, 10) <= BASELINE_LAST);
      for (const name of baseline) await client.query('INSERT INTO zangraf_migrations(name) VALUES($1) ON CONFLICT DO NOTHING', [name]);
      baseline.forEach(name => applied.add(name));
      log(`Banco existente: ${baseline.length} migrações anteriores marcadas como aplicadas.`);
    }
  }
  for (const name of files) {
    if (applied.has(name)) continue;
    const sql = stripTransaction(await readFile(new URL(name, DIRECTORY), 'utf8'));
    await client.query('BEGIN');
    try {
      await client.query(sql);
      await client.query('INSERT INTO zangraf_migrations(name) VALUES($1)', [name]);
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    }
    log('Migração aplicada: ' + name);
  }
}
