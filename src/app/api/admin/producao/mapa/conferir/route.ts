import {AdminError, adminResponse, readAdminBody, requireAdmin} from '@/lib/server/admin-access';
import {checkProductMap} from '@/lib/server/producao/sync';
import {producaoRouteError} from '@/lib/server/producao/admin-route';

/** "Conferir medidas": busca as dimensões no SAX e compara com o modelo de impressão do site. */
export async function POST(request: Request) {
  try {
    await requireAdmin(request);
    const body = await readAdminBody(request);
    if (typeof body.siteProductId !== 'string' || !body.siteProductId || body.siteProductId.length > 150) throw new AdminError('Associação inválida.', 400);
    return adminResponse({map: await checkProductMap(body.siteProductId)});
  } catch (error) { return producaoRouteError(error); }
}
