import 'server-only';
import {createHash} from 'node:crypto';
import {getDatabase} from './db';

/**
 * Limite por janela fixa guardado no MySQL (vale para todos os processos do site).
 * Complementa o limite por IP do login: este conta por conta/cliente, então trocar de IP não adianta.
 * Se a tabela ainda não existir ou o banco falhar, não bloqueia ninguém (o limite por IP continua valendo).
 */
export const limitKey = (kind: string, value: string) => `${kind}:${createHash('sha256').update(value.trim().toLowerCase()).digest('hex').slice(0, 40)}`;

/** Quantos registros o balde tem dentro da janela atual. */
export async function peekLimit(bucket: string, windowSeconds: number): Promise<number> {
  try {
    const found = await getDatabase().query<{hits: number}>('SELECT hits FROM zangraf_rate_limits WHERE bucket=$1 AND window_start>now(3)-INTERVAL $2 SECOND', [bucket, windowSeconds]);
    return Number(found.rows[0]?.hits ?? 0);
  } catch (error) { console.error('Limite de tentativas indisponível:', (error as Error).message); return 0; }
}

/** Soma um registro ao balde (a janela recomeça quando expira) e devolve o total da janela. */
export async function hitLimit(bucket: string, windowSeconds: number): Promise<number> {
  try {
    const db = getDatabase();
    // No ON DUPLICATE KEY UPDATE do MySQL as colunas mudam da esquerda para a direita: hits usa o window_start antigo, e ele é trocado depois.
    await db.query(`INSERT INTO zangraf_rate_limits(bucket,hits,window_start) VALUES($1,1,now(3))
      ON DUPLICATE KEY UPDATE hits=IF(window_start<=now(3)-INTERVAL $2 SECOND,1,hits+1),window_start=IF(window_start<=now(3)-INTERVAL $2 SECOND,now(3),window_start)`, [bucket, windowSeconds]);
    return await peekLimit(bucket, windowSeconds);
  } catch (error) { console.error('Limite de tentativas indisponível:', (error as Error).message); return 0; }
}

export async function clearLimit(bucket: string) {
  await getDatabase().query('DELETE FROM zangraf_rate_limits WHERE bucket=$1', [bucket]).catch(() => undefined);
}

/** Apaga baldes vencidos (tarefa diária de limpeza). */
export async function pruneLimits() {
  await getDatabase().query('DELETE FROM zangraf_rate_limits WHERE window_start<now(3)-INTERVAL 1 DAY');
}
