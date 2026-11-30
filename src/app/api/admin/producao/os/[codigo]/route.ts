import {adminResponse, requireAdmin} from '@/lib/server/admin-access';
import {getDatabase} from '@/lib/server/db';
import {producao} from '@/lib/server/producao/client';
import {positiveInt, producaoRouteError} from '@/lib/server/producao/admin-route';

/** Consulta a OS no SAX e indica o pedido do site correspondente, se houver. */
export async function GET(_request: Request, context: {params: Promise<{codigo: string}>}) {
  try {
    await requireAdmin();
    const codigo = positiveInt((await context.params).codigo, 'Número da OS');
    const os = await producao.consultarOs(codigo);
    const local = await getDatabase().query('SELECT id FROM zangraf_orders WHERE sax_os=$1 LIMIT 1', [codigo]).catch(() => ({rows: [] as {id: string}[]}));
    return adminResponse({os, siteOrderId: local.rows[0]?.id ?? null});
  } catch (error) { return producaoRouteError(error); }
}
