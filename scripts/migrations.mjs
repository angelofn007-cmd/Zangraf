import {readdir, readFile} from 'node:fs/promises';

/**
 * Aplica as migrações de database/mysql/*.sql uma única vez cada, em ordem, registrando em zangraf_migrations.
 *
 * No MySQL, CREATE/ALTER confirmam a transação sozinhos: um arquivo não volta atrás pela metade.
 * Por isso cada arquivo precisa poder rodar de novo sem estragar nada (CREATE TABLE IF NOT EXISTS,
 * INSERT ... ON DUPLICATE KEY UPDATE). Só é registrado depois que todas as instruções dele passam.
 */
const DIRECTORY = new URL('../database/mysql/', import.meta.url);

export async function migrationFiles() {
  return (await readdir(DIRECTORY)).filter(name => /^\d+.*\.sql$/.test(name)).sort();
}

/** Separa o arquivo em instruções pelo ";" fora de aspas e de comentários "--". */
export function splitStatements(sql) {
  const statements = [];
  let current = '';
  let quote = null;
  for (let i = 0; i < sql.length; i++) {
    const ch = sql[i];
    if (quote) {
      current += ch;
      if (ch === '\\' && quote !== '`') { current += sql[++i] ?? ''; continue; }
      if (ch === quote) {
        if (sql[i + 1] === quote) { current += sql[++i]; continue; }
        quote = null;
      }
      continue;
    }
    if (ch === '-' && sql[i + 1] === '-') {
      const end = sql.indexOf('\n', i);
      i = end === -1 ? sql.length : end;
      current += '\n';
      continue;
    }
    if (ch === "'" || ch === '"' || ch === '`') { quote = ch; current += ch; continue; }
    if (ch === ';') {
      if (current.trim()) statements.push(current.trim());
      current = '';
      continue;
    }
    current += ch;
  }
  if (current.trim()) statements.push(current.trim());
  return statements;
}

/** `client`: conexão única com query(sql, params). `log`: função para mensagens de progresso. */
export async function applyMigrations(client, log = console.log) {
  await client.query('CREATE TABLE IF NOT EXISTS zangraf_migrations (name VARCHAR(200) PRIMARY KEY, applied_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)) ENGINE=InnoDB');
  const applied = new Set((await client.query('SELECT name FROM zangraf_migrations')).rows.map(row => row.name));
  for (const name of await migrationFiles()) {
    if (applied.has(name)) continue;
    for (const statement of splitStatements(await readFile(new URL(name, DIRECTORY), 'utf8'))) await client.query(statement);
    await client.query('INSERT INTO zangraf_migrations(name) VALUES($1)', [name]);
    log('Migração aplicada: ' + name);
  }
}
