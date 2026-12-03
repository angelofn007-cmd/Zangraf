import 'server-only';
import {randomBytes} from 'node:crypto';
import {getDatabase} from './db';
import {CONSENT_VERSIONS, TERMS_VERSION, type ConsentKind} from '@/lib/legal';

/** Guarda uma escolha (histórico completo) e atualiza a lista de e-mails na mesma operação. */
export async function recordConsent(userId: string, kind: ConsentKind, granted: boolean, source: string) {
  const client = await getDatabase().connect();
  try {
    await client.query('BEGIN');
    await client.query('INSERT INTO zangraf_consents(user_id,kind,granted,version,source) VALUES($1,$2,$3,$4,$5)', [userId, kind, granted, CONSENT_VERSIONS[kind], source.slice(0, 40)]);
    if (kind === 'marketing') await client.query(`INSERT INTO zangraf_marketing_list(user_id,token,subscribed,version) VALUES($1,$2,$3,$4) AS novo
      ON DUPLICATE KEY UPDATE subscribed=novo.subscribed,version=novo.version,updated_at=now(3)`, [userId, randomBytes(32).toString('base64url'), granted, CONSENT_VERSIONS.marketing]);
    await client.query('COMMIT');
  } catch (error) { await client.query('ROLLBACK'); throw error; } finally { client.release(); }
}
export async function hasAcceptedTerms(userId: string) {
  const result = await getDatabase().query("SELECT 1 FROM zangraf_consents WHERE user_id=$1 AND kind='terms' AND granted AND version=$2 LIMIT 1", [userId, TERMS_VERSION]);
  return result.rowCount > 0;
}
/** Última escolha de cada tipo. */
export async function currentConsents(userId: string): Promise<Record<ConsentKind, boolean>> {
  const result = await getDatabase().query('SELECT kind,granted FROM zangraf_consents WHERE user_id=$1 ORDER BY id', [userId]);
  const state = {terms: false, marketing: false, ai: false};
  for (const row of result.rows) state[row.kind as ConsentKind] = row.granted === true;
  return state;
}
export async function consentHistory(userId: string) {
  return (await getDatabase().query('SELECT kind,granted,version,source,created_at FROM zangraf_consents WHERE user_id=$1 ORDER BY id DESC', [userId])).rows;
}
/** Cancela pelo link do e-mail. Token errado não revela nada. */
export async function unsubscribe(token: string) {
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) return false;
  const found = await getDatabase().query('SELECT user_id,subscribed FROM zangraf_marketing_list WHERE BINARY token=$1', [token]);
  if (!found.rowCount) return false;
  if (found.rows[0].subscribed) await recordConsent(found.rows[0].user_id, 'marketing', false, 'link do e-mail');
  return true;
}
