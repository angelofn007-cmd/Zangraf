import type {Pool, PoolOptions} from 'mysql2/promise';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = Record<string, any>;
export type WrappedResult<R = Row> = {rows: R[]; rowCount: number; insertId?: number};
export type WrappedClient = {query<R = Row>(sql: string, params?: unknown[]): Promise<WrappedResult<R>>; release(): void};
export type WrappedPool = {
  pool: Pool;
  query<R = Row>(sql: string, params?: unknown[]): Promise<WrappedResult<R>>;
  connect(): Promise<WrappedClient>;
  end(): Promise<void>;
};

export function toMysqlQuery(sql: string, params?: unknown[]): {sql: string; values: unknown[]};
export function mysqlPoolOptions(url: string, extra?: Partial<PoolOptions>): PoolOptions;
export function createMysqlPool(url: string, extra?: Partial<PoolOptions>): Pool;
export function wrapMysqlPool(pool: Pool): WrappedPool;
