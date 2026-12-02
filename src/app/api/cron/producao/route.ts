import {timingSafeEqual} from 'node:crypto';
import {producaoConfigured} from '@/lib/server/producao/client';
import {deliverOrder, pendingDeliveries} from '@/lib/server/producao/delivery';
import {autoDeliveryEnabled} from '@/lib/server/producao/ftp-config';

export const maxDuration = 300;
export const dynamic = 'force-dynamic';

/**
 * Rede de segurança do envio automático: tenta de novo os pedidos pagos cuja entrega à produção
 * falhou, ficou pela metade ou nunca começou. Chamado todo dia pelo cron do servidor (docs/R2-E-CRON.md),
 * que manda "Authorization: Bearer <CRON_SECRET>". Sem CRON_SECRET a rota fica desligada.
 */
function authorized(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || secret.length < 16) return false;
  const given = Buffer.from(request.headers.get('authorization') ?? '');
  const expected = Buffer.from('Bearer ' + secret);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

export async function GET(request: Request) {
  if (!authorized(request)) return Response.json({message: 'Não autorizado.'}, {status: 401});
  if (!producaoConfigured() || !autoDeliveryEnabled(process.env)) return Response.json({skipped: true});
  const started = Date.now();
  const results: {order: string; status: string}[] = [];
  for (const id of await pendingDeliveries(5)) {
    const left = 240_000 - (Date.now() - started);
    if (left < 30_000) break;
    const result = await deliverOrder(id, {budgetMs: left - 20_000}).catch(() => ({status: 'erro'}));
    results.push({order: id.slice(0, 8), status: result.status});
  }
  return Response.json({results}, {headers: {'Cache-Control': 'no-store'}});
}
