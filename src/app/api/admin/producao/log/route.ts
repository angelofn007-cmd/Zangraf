import {adminResponse, requireAdmin} from '@/lib/server/admin-access';
import {getDatabase} from '@/lib/server/db';
import {recentLog} from '@/lib/server/producao/sync';
import {producaoRouteError} from '@/lib/server/producao/admin-route';

/** Últimas chamadas à produção e últimos avisos recebidos pelo webhook. */
export async function GET() {
  try {
    await requireAdmin();
    const [log, webhooks] = await Promise.all([
      recentLog(60).catch(() => []),
      getDatabase().query('SELECT CAST(id AS CHAR) AS id,received_at,payload FROM zangraf_sax_webhooks ORDER BY received_at DESC LIMIT 20').then(r => r.rows).catch(() => []),
    ]);
    return adminResponse({log, webhooks});
  } catch (error) { return producaoRouteError(error); }
}
