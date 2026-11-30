import {AdminError, adminResponse, readAdminBody, requireAdmin} from '@/lib/server/admin-access';
import {listSiteCustomers, sendCustomer, type CustomerTier} from '@/lib/server/producao/sync';
import {auditAdmin, producaoRouteError} from '@/lib/server/producao/admin-route';

/** Clientes do site com o nível do cadastro (login primário / certificado) e a situação no SAX. */
export async function GET(request: Request) {
  try {
    await requireAdmin();
    const params = new URL(request.url).searchParams;
    const tierParam = params.get('tier');
    const tier: CustomerTier = tierParam === 'primario' || tierParam === 'certificado' ? tierParam : 'todos';
    const offset = Math.max(0, Number.parseInt(params.get('offset') || '0', 10) || 0);
    return adminResponse(await listSiteCustomers({tier, search: params.get('q') || '', limit: 50, offset}));
  } catch (error) { return producaoRouteError(error); }
}

/** Envia um cliente certificado ao SAX. */
export async function POST(request: Request) {
  try {
    const session = await requireAdmin(request);
    const body = await readAdminBody(request);
    if (typeof body.userId !== 'string' || !body.userId || body.userId.length > 128) throw new AdminError('Cliente inválido.', 400);
    const result = await sendCustomer(body.userId);
    await auditAdmin(session.user.id, 'sax-customer', body.userId);
    return adminResponse(result);
  } catch (error) { return producaoRouteError(error); }
}
