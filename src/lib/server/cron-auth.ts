import 'server-only';
import {timingSafeEqual} from 'node:crypto';

/** "Authorization: Bearer <CRON_SECRET>". Sem CRON_SECRET (16+ caracteres) as rotas de tarefa ficam desligadas. */
export function cronAuthorized(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || secret.length < 16) return false;
  const given = Buffer.from(request.headers.get('authorization') ?? '');
  const expected = Buffer.from('Bearer ' + secret);
  return given.length === expected.length && timingSafeEqual(given, expected);
}
