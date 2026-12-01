import {AdminError, adminResponse, readAdminBody, requireAdmin} from '@/lib/server/admin-access';
import {ensureBlankCodes, getProductCodes, listProductMaps, saveProductCodes} from '@/lib/server/producao/sync';
import {auditAdmin, producaoRouteError} from '@/lib/server/producao/admin-route';
import {blankCount} from '@/lib/sax-codes.mjs';

/**
 * Códigos SAX de cada produto do site.
 * GET ?produto=<id>: os espaços de código do produto (salvos + padrão da regra, em branco).
 * GET sem produto: cria os espaços em branco que faltam e devolve o resumo de todos.
 */
export async function GET(request: Request) {
  try {
    await requireAdmin();
    const id = new URL(request.url).searchParams.get('produto');
    if (id) return adminResponse({codes: await getProductCodes(id)});
    const created = await ensureBlankCodes();
    const maps = await listProductMaps();
    return adminResponse({
      created,
      summary: maps.map(m => ({siteProductId: m.siteProductId, tipo: m.tipo, total: m.slots?.length ?? 0, blank: blankCount(m.slots)})),
    });
  } catch (error) { return producaoRouteError(error); }
}

export async function PUT(request: Request) {
  try {
    const session = await requireAdmin(request);
    const body = await readAdminBody(request);
    if (typeof body.siteProductId !== 'string' || !body.siteProductId) throw new AdminError('Produto inválido.', 400);
    const codes = await saveProductCodes(body.siteProductId, body);
    await auditAdmin(session.user.id, 'sax-codes-save', body.siteProductId);
    return adminResponse({codes});
  } catch (error) { return producaoRouteError(error); }
}
