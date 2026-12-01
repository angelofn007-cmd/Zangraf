#!/usr/bin/env node
/**
 * Copia todos os dados do banco atual do site (PostgreSQL) para o MySQL novo.
 *
 *   ORIGEM_POSTGRES_URL='postgres://…'  DATABASE_URL='mysql://…'  node scripts/copiar-postgres-para-mysql.mjs
 *     → ensaio: só mostra o que seria copiado (não grava nada).
 *   … node scripts/copiar-postgres-para-mysql.mjs --executar
 *     → copia. O MySQL precisa já ter as tabelas (rode antes: node scripts/prepare-db.mjs com a mesma DATABASE_URL).
 *   … --executar --substituir
 *     → se o MySQL já tiver dados do site (nova tentativa), apaga e copia de novo.
 *
 * Segurança:
 *  - nunca altera o PostgreSQL (só lê, numa transação somente leitura);
 *  - copia só as tabelas que existem nos dois bancos (tabelas de outros sistemas no MySQL ficam intactas);
 *  - tudo numa transação no MySQL: se algo falhar, nada fica pela metade;
 *  - no fim, confere a quantidade de linhas e as chaves estrangeiras de cada tabela;
 *  - nunca mostra senhas.
 */
process.env.TZ = 'UTC'; // datas sem fuso do PostgreSQL são lidas como UTC, igual ao MySQL do site

const {default: pg} = await import('pg');
const {createMysqlPool} = await import('../src/lib/mysql-query.mjs');

const args = new Set(process.argv.slice(2));
const execute = args.has('--executar'), replace = args.has('--substituir');
const source = process.env.ORIGEM_POSTGRES_URL, target = process.env.DATABASE_URL;
if (!source || !target) { console.error('Defina ORIGEM_POSTGRES_URL (banco atual) e DATABASE_URL (MySQL novo).'); process.exit(2); }
const SKIP = new Set(['zangraf_migrations', 'schema_migrations']);
const BATCH = 200;
const host = value => { try { const u = new URL(value); return `${u.hostname}${u.port ? ':' + u.port : ''}${u.pathname}`; } catch { return '(URL inválida)'; } };

const pgClient = new pg.Client({connectionString: source, connectionTimeoutMillis: 15_000});
const pool = createMysqlPool(target, {connectionLimit: 1, connectTimeout: 15_000});
let my;
let failed = false;
try {
  await pgClient.connect();
  await pgClient.query('BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
  my = await pool.getConnection();
  console.log(`Origem (PostgreSQL): ${host(source)}\nDestino (MySQL):     ${host(target)}\n${execute ? 'Modo: CÓPIA' + (replace ? ' (substituindo os dados do site no destino)' : '') : 'Modo: ensaio (nada é gravado). Use --executar para copiar.'}\n`);

  const sourceTables = (await pgClient.query("SELECT table_name FROM information_schema.tables WHERE table_schema='public' AND table_type='BASE TABLE'")).rows.map(r => r.table_name);
  const [targetRows] = await my.query("SELECT table_name AS name FROM information_schema.tables WHERE table_schema=DATABASE() AND table_type='BASE TABLE'");
  const targetTables = new Map(targetRows.map(r => [String(r.name).toLowerCase(), String(r.name)]));
  if (!targetTables.has('zangraf_orders') || !targetTables.has('user')) throw new Error('O MySQL ainda não tem as tabelas do site. Rode antes: node scripts/prepare-db.mjs (com a mesma DATABASE_URL).');

  const plan = [], onlySource = [];
  for (const table of sourceTables.sort()) {
    if (SKIP.has(table)) continue;
    const mysqlName = targetTables.get(table.toLowerCase());
    if (!mysqlName) { onlySource.push(table); continue; }
    const pgCols = (await pgClient.query("SELECT column_name FROM information_schema.columns WHERE table_schema='public' AND table_name=$1 ORDER BY ordinal_position", [table])).rows.map(r => r.column_name);
    const [myCols] = await my.query('SELECT column_name AS name, data_type AS type, column_type AS ctype, is_nullable AS nullable, column_default AS def, extra FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name=? ORDER BY ordinal_position', [mysqlName]);
    const byLower = new Map(myCols.map(c => [String(c.name).toLowerCase(), c]));
    const columns = pgCols.filter(c => byLower.has(c.toLowerCase())).map(c => ({pg: c, my: byLower.get(c.toLowerCase())}));
    const dropped = pgCols.filter(c => !byLower.has(c.toLowerCase()));
    const missingRequired = myCols.filter(c => c.nullable === 'NO' && c.def === null && !String(c.extra).includes('auto_increment') && !pgCols.some(p => p.toLowerCase() === String(c.name).toLowerCase())).map(c => c.name);
    const count = Number((await pgClient.query(`SELECT count(*)::bigint AS n FROM "${table}"`)).rows[0].n);
    const [[existing]] = await my.query(`SELECT COUNT(*) AS n FROM \`${mysqlName}\``);
    plan.push({table, mysqlName, columns, dropped, missingRequired, count, existing: Number(existing.n)});
  }

  console.log('Tabela'.padEnd(36) + 'Linhas na origem'.padStart(17) + 'Já no destino'.padStart(15));
  for (const p of plan) {
    console.log(p.table.padEnd(36) + String(p.count).padStart(17) + String(p.existing).padStart(15));
    if (p.dropped.length) console.log(`   ! colunas que não existem no MySQL e ficam de fora: ${p.dropped.join(', ')}`);
    if (p.missingRequired.length) console.log(`   ✖ colunas obrigatórias no MySQL sem dado na origem: ${p.missingRequired.join(', ')}`);
  }
  if (onlySource.length) console.log(`\n! Tabelas só do PostgreSQL (não copiadas): ${onlySource.join(', ')}`);
  const blocking = plan.filter(p => p.missingRequired.length && p.count > 0);
  if (blocking.length) throw new Error(`Estrutura diferente em: ${blocking.map(p => p.table).join(', ')}. Rode node scripts/prepare-db.mjs no MySQL e tente de novo.`);
  const busy = plan.filter(p => p.existing > 0);
  // O catálogo (produtos, configurações) é semeado pelas migrações do MySQL: é substituído pelo do site no ar.
  const seeded = new Set(['zangraf_products', 'zangraf_settings', 'zangraf_sax_product_map', 'zangraf_sax_product_codes', 'zangraf_admins']);
  const conflicts = busy.filter(p => !seeded.has(p.table) && p.count > 0);
  if (!execute) {
    console.log(`\nEnsaio concluído: ${plan.reduce((s, p) => s + p.count, 0)} linhas em ${plan.length} tabelas seriam copiadas.`);
    if (conflicts.length && !replace) console.log(`! O destino já tem dados em: ${conflicts.map(p => p.table).join(', ')}. Para copiar mesmo assim, use --executar --substituir.`);
  } else {
    if (conflicts.length && !replace) throw new Error(`O destino já tem dados em: ${conflicts.map(p => p.table).join(', ')}. Nada foi gravado. Se for uma nova tentativa, use --executar --substituir.`);
    await my.query('SET FOREIGN_KEY_CHECKS=0');
    await my.query('START TRANSACTION');
    try {
      for (const p of plan) {
        // Substitui o que existir no destino para as tabelas que vêm da origem (catálogo semeado ou nova tentativa).
        // Tabela semeada pelo MySQL e vazia na origem (ex.: espaços de código SAX): fica como está.
        if (!p.count && seeded.has(p.table)) continue;
        if (p.existing) await my.query(`DELETE FROM \`${p.mysqlName}\``);
        if (!p.count) continue;
        const cols = p.columns.map(c => `\`${c.my.name}\``).join(',');
        const select = p.columns.map(c => `"${c.pg}"`).join(',');
        const order = (await pgClient.query(`SELECT a.attname FROM pg_index i JOIN pg_attribute a ON a.attrelid=i.indrelid AND a.attnum=ANY(i.indkey) WHERE i.indrelid=$1::regclass AND i.indisprimary`, [`"${p.table}"`])).rows.map(r => `"${r.attname}"`);
        let copied = 0;
        for (let offset = 0; ; offset += BATCH) {
          const rows = (await pgClient.query(`SELECT ${select} FROM "${p.table}" ${order.length ? 'ORDER BY ' + order.join(',') : ''} LIMIT ${BATCH} OFFSET ${offset}`)).rows;
          if (!rows.length) break;
          const values = rows.map(row => p.columns.map(c => convert(row[c.pg], c.my)));
          await my.query(`INSERT INTO \`${p.mysqlName}\` (${cols}) VALUES ?`, [values]);
          copied += rows.length;
          if (rows.length < BATCH) break;
        }
        process.stdout.write(`  ✔ ${p.table}: ${copied}\n`);
      }
      // Conferência antes de confirmar: mesma quantidade de linhas e nenhuma chave estrangeira quebrada.
      for (const p of plan) {
        const [[n]] = await my.query(`SELECT COUNT(*) AS n FROM \`${p.mysqlName}\``);
        const expected = !p.count && seeded.has(p.table) ? p.existing : p.count;
        if (Number(n.n) !== expected) throw new Error(`${p.table}: ${n.n} linhas no MySQL, ${expected} esperadas.`);
      }
      const [fks] = await my.query(`SELECT k.TABLE_NAME AS t, k.COLUMN_NAME AS c, k.REFERENCED_TABLE_NAME AS rt, k.REFERENCED_COLUMN_NAME AS rc
        FROM information_schema.KEY_COLUMN_USAGE k WHERE k.TABLE_SCHEMA=DATABASE() AND k.REFERENCED_TABLE_NAME IS NOT NULL`);
      for (const fk of fks) {
        if (!plan.some(p => p.mysqlName === fk.t)) continue;
        const [[broken]] = await my.query(`SELECT COUNT(*) AS n FROM \`${fk.t}\` x LEFT JOIN \`${fk.rt}\` y ON y.\`${fk.rc}\`=x.\`${fk.c}\` WHERE x.\`${fk.c}\` IS NOT NULL AND y.\`${fk.rc}\` IS NULL`);
        if (Number(broken.n)) throw new Error(`${fk.t}.${fk.c}: ${broken.n} linha(s) apontam para ${fk.rt} inexistente.`);
      }
      // Produtos que já tinham códigos SAX no banco antigo (lâmina/capa/estojo): os espaços em branco
      // criados no MySQL não podem esconder esses códigos. Remove só os espaços totalmente em branco deles.
      if (targetTables.has('zangraf_sax_product_codes') && plan.some(p => p.table === 'zangraf_sax_product_map' && p.count)) {
        const [legacy] = await my.query(`SELECT m.site_product_id AS id FROM zangraf_sax_product_map m
          WHERE m.lamina_codigo IS NOT NULL AND NOT EXISTS (SELECT 1 FROM zangraf_sax_product_codes c WHERE c.site_product_id=m.site_product_id AND c.codigo IS NOT NULL)`);
        if (legacy.length) {
          await my.query('DELETE FROM zangraf_sax_product_codes WHERE site_product_id IN (?)', [legacy.map(r => r.id)]);
          console.log(`  ✔ códigos SAX do banco antigo mantidos em ${legacy.length} produto(s)`);
        }
      }
      await my.query('COMMIT');
    } catch (error) {
      await my.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      await my.query('SET FOREIGN_KEY_CHECKS=1').catch(() => undefined);
    }
    console.log(`\n✔ Cópia concluída e conferida: ${plan.reduce((s, p) => s + p.count, 0)} linhas em ${plan.length} tabelas.`);
  }
} catch (error) {
  failed = true;
  console.error('\n✖ ' + (error.sqlMessage ?? error.message) + (execute ? '\nNada foi gravado no MySQL (a cópia é feita de uma vez só).' : ''));
} finally {
  await pgClient.query('ROLLBACK').catch(() => undefined);
  await pgClient.end().catch(() => undefined);
  my?.release();
  await pool.end().catch(() => undefined);
  process.exit(failed ? 1 : 0);
}

/** Valor do PostgreSQL → coluna do MySQL. */
function convert(value, column) {
  if (value === null || value === undefined) return null;
  const type = String(column.type).toLowerCase();
  if (type === 'json') return JSON.stringify(value);
  if (typeof value === 'boolean') return value ? 1 : 0;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  if (Array.isArray(value) || (typeof value === 'object' && !Buffer.isBuffer(value))) return JSON.stringify(value);
  if (type === 'tinyint' && String(column.ctype).toLowerCase() === 'tinyint(1)' && typeof value === 'string') return ['t', 'true', '1'].includes(value.toLowerCase()) ? 1 : 0;
  return value;
}
