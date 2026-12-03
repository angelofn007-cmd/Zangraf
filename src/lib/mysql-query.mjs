// Conexão com o MySQL usada pelo site (rotas) e pelos scripts de banco.
// Mantém a interface que o código já usava ({rows, rowCount}, connect()/release())
// e aceita os marcadores $1, $2... nas consultas: eles viram ? com os valores na ordem certa.
import mysql from 'mysql2';

/**
 * Troca $1, $2... por ? e devolve os valores na ordem em que aparecem (um $1 repetido
 * repete o valor). Ignora o que estiver dentro de '...', "..." e `...`.
 */
export function toMysqlQuery(sql, params = []) {
  const values = [];
  let out = '';
  let quote = null;
  for (let i = 0; i < sql.length; i++) {
    const ch = sql[i];
    if (quote) {
      out += ch;
      if (ch === '\\') { out += sql[++i] ?? ''; continue; }
      if (ch === quote) {
        if (sql[i + 1] === quote) { out += sql[++i]; continue; }
        quote = null;
      }
      continue;
    }
    if (ch === "'" || ch === '"' || ch === '`') { quote = ch; out += ch; continue; }
    if (ch === '$' && /\d/.test(sql[i + 1] ?? '')) {
      let j = i + 1;
      while (/\d/.test(sql[j] ?? '')) j++;
      const index = Number(sql.slice(i + 1, j)) - 1;
      if (index < 0 || index >= params.length) throw new Error(`Valor $${index + 1} não informado na consulta.`);
      values.push(toMysqlValue(params[index]));
      out += '?';
      i = j - 1;
      continue;
    }
    out += ch;
  }
  return {sql: out, values};
}

/** Objetos simples viram JSON (o mysql2 transformaria em "chave = valor"). */
function toMysqlValue(value) {
  if (value === undefined) return null;
  if (value && typeof value === 'object' && !(value instanceof Date) && !Buffer.isBuffer(value) && !Array.isArray(value)) return JSON.stringify(value);
  return value;
}

/** TINYINT(1) volta como true/false, como os booleanos do banco antigo. */
function typeCast(field, next) {
  if (field.type === 'TINY' && field.length === 1) {
    const value = field.string();
    return value === null ? null : value === '1';
  }
  return next();
}

/**
 * Conexão criptografada pela DATABASE_URL: ?ssl=true confere o certificado do servidor;
 * ?ssl=certificado-proprio criptografa sem conferir (servidor com certificado autoassinado).
 */
function sslOption(value) {
  if (!value || value === 'false') return {};
  if (value === 'certificado-proprio') return {ssl: {rejectUnauthorized: false, minVersion: 'TLSv1.2'}};
  if (value === 'true' || value === 'required') return {ssl: {rejectUnauthorized: true, minVersion: 'TLSv1.2'}};
  throw new Error('DATABASE_URL: use ?ssl=true ou ?ssl=certificado-proprio');
}

// maxIdle 1: conexões paradas além de uma fecham em 10 s. Hospedagens compartilhadas limitam as
// conexões por usuário (às vezes 15-30), e cada instância do site na Vercel tem o seu pool.
export function mysqlPoolOptions(url, extra = {}) {
  const parsed = new URL(url);
  // Servidor próprio: DATABASE_CONEXOES=30. Sem a variável fica 5, seguro para hospedagem compartilhada.
  const wanted = Number(process.env.DATABASE_CONEXOES);
  const connections = Number.isInteger(wanted) && wanted >= 1 && wanted <= 100 ? wanted : 5;
  if (!/^mysql2?:$/.test(parsed.protocol)) throw new Error('DATABASE_URL precisa começar com mysql://');
  return {
    host: parsed.hostname, port: Number(parsed.port || 3306),
    user: decodeURIComponent(parsed.username), password: decodeURIComponent(parsed.password),
    database: decodeURIComponent(parsed.pathname.replace(/^\//, '')),
    charset: 'utf8mb4_0900_ai_ci', timezone: 'Z', dateStrings: false, decimalNumbers: true,
    supportBigNumbers: true, bigNumberStrings: false, typeCast,
    waitForConnections: true, connectionLimit: connections, maxIdle: connections > 5 ? 5 : 1, idleTimeout: 10_000, connectTimeout: 5_000,
    enableKeepAlive: true, ...sslOption(parsed.searchParams.get('ssl')), ...extra,
  };
}

/** Pool do mysql2 (versão com promessas). Toda conexão nova usa o fuso UTC. */
export function createMysqlPool(url, extra = {}) {
  const pool = mysql.createPool(mysqlPoolOptions(url, extra));
  pool.on('connection', connection => { connection.query("SET time_zone = '+00:00'"); });
  return pool.promise();
}

function resultOf(rows) {
  if (Array.isArray(rows)) return {rows, rowCount: rows.length};
  return {rows: [], rowCount: rows?.affectedRows ?? 0, insertId: rows?.insertId};
}

async function run(target, text, params) {
  const {sql, values} = toMysqlQuery(text, params);
  const [rows] = await target.query({sql, values});
  return resultOf(rows);
}

/**
 * Embrulha o pool: query(sql, params) e connect() → cliente com query/release.
 * Travas de nome (GET_LOCK) do cliente são soltas no COMMIT/ROLLBACK e ao devolver a conexão.
 */
export function wrapMysqlPool(pool) {
  return {
    pool,
    query: (text, params) => run(pool, text, params),
    async connect() {
      const connection = await pool.getConnection();
      let locked = false;
      const releaseLocks = async () => { if (locked) { locked = false; await connection.query('DO RELEASE_ALL_LOCKS()').catch(() => undefined); } };
      return {
        async query(text, params) {
          if (/^\s*SELECT\s+GET_LOCK\(/i.test(text)) locked = true;
          const result = await run(connection, text, params);
          if (/^\s*(COMMIT|ROLLBACK)\s*;?\s*$/i.test(text)) await releaseLocks();
          return result;
        },
        release() {
          releaseLocks().finally(() => connection.release());
        },
      };
    },
    end: () => pool.end(),
  };
}
