import 'server-only';
import {createMysqlPool, wrapMysqlPool} from '@/lib/mysql-query.mjs';

/** Linha devolvida pelo banco. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = Record<string, any>;
export type QueryResult<R = Row> = {rows: R[]; rowCount: number; insertId?: number};
export type DbClient = {query<R = Row>(sql: string, params?: unknown[]): Promise<QueryResult<R>>; release(): void};
export type Database = {
  query<R = Row>(sql: string, params?: unknown[]): Promise<QueryResult<R>>;
  connect(): Promise<DbClient>;
};

/**
 * Um único pool por processo, guardado no globalThis: no modo de desenvolvimento cada recarga do código
 * avaliaria este arquivo de novo e abriria um pool novo sem fechar o antigo (as conexões acumulavam até o
 * MySQL recusar novas). No site no ar não muda nada.
 */
const shared = globalThis as typeof globalThis & {__zangrafMysqlPool?: ReturnType<typeof createMysqlPool>; __zangrafDatabase?: Database};

export function databaseConfigured() { return Boolean(process.env.DATABASE_URL); }

/** Pool do mysql2 (usado direto pela autenticação, better-auth). */
export function getMysqlPool() {
  if (!process.env.DATABASE_URL) throw new Error('Banco de dados não configurado');
  return shared.__zangrafMysqlPool ??= createMysqlPool(process.env.DATABASE_URL);
}

/** Banco do site (MySQL). Aceita $1, $2... nas consultas. */
export function getDatabase(): Database {
  return shared.__zangrafDatabase ??= wrapMysqlPool(getMysqlPool()) as Database;
}
