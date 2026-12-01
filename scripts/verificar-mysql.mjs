#!/usr/bin/env node
/**
 * Confere se um servidor MySQL serve para o site, ANTES da mudança. Não altera nenhum dado:
 * só cria e apaga uma tabela de teste com nome próprio.
 *
 *   DATABASE_URL='mysql://usuario:senha@servidor:3306/banco' node scripts/verificar-mysql.mjs
 *
 * Confere: conexão e tempo de resposta, MySQL 8.0.19 ou mais novo (MariaDB não serve), conjunto de
 * caracteres do site, permissões (criar/alterar tabelas, índices, chaves estrangeiras, travas),
 * conexão criptografada, tamanho máximo de pacote e se o banco está vazio.
 * Nunca mostra a senha.
 */
import {createMysqlPool} from '../src/lib/mysql-query.mjs';

const url = process.env.DATABASE_URL;
if (!url) { console.error('Defina DATABASE_URL=mysql://usuario:senha@servidor:3306/banco'); process.exit(2); }
let target;
try { const u = new URL(url); target = `${u.hostname}:${u.port || 3306}/${u.pathname.slice(1)}`; } catch { console.error('DATABASE_URL inválida.'); process.exit(2); }

const results = [];
const ok = (label, detail = '') => results.push({level: 'ok', label, detail});
const warn = (label, detail) => results.push({level: 'aviso', label, detail});
const fail = (label, detail) => results.push({level: 'erro', label, detail});
const TEST = 'zangraf_verificacao_tmp';

console.log(`Conferindo ${target} …\n`);
const pool = createMysqlPool(url, {connectionLimit: 1, connectTimeout: 15_000});
let connection;
try {
  const started = Date.now();
  connection = await pool.getConnection();
  await connection.query('SELECT 1');
  const ms = Date.now() - started;
  ok('Conexão', `${ms} ms para conectar`);
  const t = Date.now(); for (let i = 0; i < 5; i++) await connection.query('SELECT 1');
  const each = Math.round((Date.now() - t) / 5);
  if (each > 150) warn('Tempo de resposta', `${each} ms por consulta: o site vai ficar lento. Prefira um servidor no Brasil (o site roda em São Paulo).`);
  else ok('Tempo de resposta', `${each} ms por consulta`);

  const [[info]] = await connection.query('SELECT VERSION() AS v, @@version_comment AS c');
  const version = String(info.v), comment = String(info.c ?? '');
  const [major, minor, patch] = version.split(/[.-]/).map(Number);
  if (/mariadb/i.test(version + comment)) fail('Versão', `${version} é MariaDB. O site precisa de MySQL 8.0.19 ou mais novo (usa recursos que o MariaDB não tem).`);
  else if (major < 8 || (major === 8 && minor === 0 && patch < 19)) fail('Versão', `MySQL ${version}. Precisa ser 8.0.19 ou mais novo.`);
  else ok('Versão', `MySQL ${version}`);

  const [collation] = await connection.query("SHOW COLLATION WHERE Collation='utf8mb4_0900_ai_ci'");
  if (collation.length) ok('Acentos e emojis (utf8mb4)'); else fail('Acentos e emojis (utf8mb4)', 'O servidor não tem utf8mb4_0900_ai_ci (sinal de MariaDB ou MySQL antigo).');

  const [[engine]] = await connection.query('SELECT @@default_storage_engine AS e');
  if (String(engine.e).toLowerCase() === 'innodb') ok('Motor das tabelas', 'InnoDB'); else warn('Motor das tabelas', `${engine.e} (o site cria as tabelas como InnoDB mesmo assim).`);

  const [[packet]] = await connection.query('SELECT @@max_allowed_packet AS p');
  const mb = Number(packet.p) / 1024 / 1024;
  if (mb < 16) warn('Tamanho de pacote', `${mb.toFixed(0)} MB. Peça 64 MB (max_allowed_packet): o catálogo e os álbuns salvam JSONs grandes.`);
  else ok('Tamanho de pacote', `${mb.toFixed(0)} MB`);

  const [[limits]] = await connection.query('SELECT @@max_connections AS total, @@max_user_connections AS porUsuario');
  const perUser = Number(limits.porUsuario) || Number(limits.total);
  if (perUser < 20) warn('Limite de conexões', `${perUser} por usuário. Peça pelo menos 30: cada instância do site abre até 5 conexões.`);
  else ok('Limite de conexões', `${perUser} por usuário`);

  const [ssl] = await connection.query("SHOW SESSION STATUS LIKE 'Ssl_cipher'");
  if (ssl[0]?.Value) ok('Conexão criptografada', ssl[0].Value);
  else warn('Conexão criptografada', 'A conexão não está criptografada. Peça para habilitar SSL/TLS no MySQL e acrescente ?ssl=true à DATABASE_URL (ou ?ssl=certificado-proprio se o certificado for autoassinado).');

  // Permissões: cria, altera, indexa, usa chave estrangeira, CHECK, trava e apaga uma tabela de teste.
  try {
    await connection.query(`DROP TABLE IF EXISTS ${TEST}_filho, ${TEST}`);
    await connection.query(`CREATE TABLE ${TEST} (id INT PRIMARY KEY, dados JSON NULL, CHECK (id > 0)) ENGINE=InnoDB`);
    await connection.query(`CREATE TABLE ${TEST}_filho (id INT PRIMARY KEY, pai INT NOT NULL, FOREIGN KEY (pai) REFERENCES ${TEST}(id) ON DELETE CASCADE) ENGINE=InnoDB`);
    await connection.query(`ALTER TABLE ${TEST} ADD COLUMN nome VARCHAR(20) NULL`);
    await connection.query(`CREATE INDEX ${TEST}_nome ON ${TEST}(nome)`);
    await connection.query(`INSERT INTO ${TEST}(id,dados,nome) VALUES (1, ?, 'ação ✓')`, [JSON.stringify({a: 1})]);
    await connection.query(`INSERT INTO ${TEST}(id,nome) VALUES (1,'x') AS novo ON DUPLICATE KEY UPDATE nome=novo.nome`);
    const [[row]] = await connection.query(`SELECT JSON_EXTRACT(dados,'$.a') AS a, nome FROM ${TEST} WHERE id=1`);
    if (Number(row.a) !== 1 || row.nome !== 'x') throw new Error('Leitura diferente do gravado.');
    const [[lock]] = await connection.query("SELECT GET_LOCK('zangraf-verificacao',5) AS ok");
    await connection.query("DO RELEASE_LOCK('zangraf-verificacao')");
    if (Number(lock.ok) !== 1) throw new Error('GET_LOCK não funcionou.');
    await connection.query(`SET @sql = 'DO 0'`); await connection.query('PREPARE s FROM @sql'); await connection.query('EXECUTE s'); await connection.query('DEALLOCATE PREPARE s');
    ok('Permissões', 'criar/alterar tabelas, índices, chaves estrangeiras, JSON, travas');
  } catch (error) {
    fail('Permissões', `${error.code ?? ''} ${error.sqlMessage ?? error.message}. O usuário precisa de todas as permissões NESTE banco (GRANT ALL ON banco.*).`);
  } finally {
    await connection.query(`DROP TABLE IF EXISTS ${TEST}_filho, ${TEST}`).catch(() => undefined);
  }

  const [[tables]] = await connection.query('SELECT COUNT(*) AS n FROM information_schema.tables WHERE table_schema = DATABASE()');
  const [[site]] = await connection.query("SELECT COUNT(*) AS n FROM information_schema.tables WHERE table_schema = DATABASE() AND (table_name LIKE 'zangraf\\_%' OR table_name IN ('user','session','account','verification'))");
  if (!Number(tables.n)) ok('Banco', 'vazio: pronto para receber o site');
  else if (Number(site.n)) warn('Banco', `já tem ${site.n} tabela(s) do site. Se for uma nova tentativa, use --substituir no copiador.`);
  else warn('Banco', `tem ${tables.n} tabela(s) de outro sistema. O site só cria as dele, mas o ideal é um banco só para o site.`);
} catch (error) {
  const code = error.code ?? '';
  fail('Conexão', code === 'ER_ACCESS_DENIED_ERROR' ? 'Usuário ou senha recusados (ou o usuário não pode entrar a partir deste endereço: libere o host % no "MySQL remoto").'
    : code === 'ETIMEDOUT' || code === 'ECONNREFUSED' ? 'O servidor não respondeu. Libere o acesso remoto ao MySQL (porta 3306) para qualquer IP (%), porque o site na Vercel muda de IP.'
    : code === 'ENOTFOUND' ? 'Endereço do servidor não encontrado.'
    : code === 'ER_BAD_DB_ERROR' ? 'O banco informado não existe. Crie o banco no painel da hospedagem.'
    : `${code} ${error.message}`);
} finally {
  connection?.release();
  await pool.end().catch(() => undefined);
}

const icon = {ok: '✔', aviso: '!', erro: '✖'};
for (const r of results) console.log(`${icon[r.level]} ${r.label}${r.detail ? ': ' + r.detail : ''}`);
const errors = results.filter(r => r.level === 'erro').length, warnings = results.filter(r => r.level === 'aviso').length;
console.log(errors ? `\n✖ ${errors} problema(s) impedem o uso deste servidor.` : warnings ? `\n✔ Serve para o site, com ${warnings} aviso(s).` : '\n✔ Servidor pronto para o site.');
process.exit(errors ? 1 : 0);
