import {AdminError, adminResponse, readAdminBody, requireAdmin} from '@/lib/server/admin-access';
import {ordersSaxInfo, sendOrder} from '@/lib/server/producao/sync';
import {auditAdmin, positiveInt, producaoRouteError} from '@/lib/server/producao/admin-route';

/** Situação no SAX (OS, status) dos pedidos mais recentes. */
export async function GET() {
  try {
    await requireAdmin();
    return adminResponse({orders: await ordersSaxInfo(100)});
  } catch (error) { return producaoRouteError(error); }
}

/** Gera (ou reencontra, pela chave de integração) a OS do pedido no SAX. */
export async function POST(request: Request) {
  try {
    const session = await requireAdmin(request);
    const body = await readAdminBody(request);
    if (typeof body.orderId !== 'string' || !/^[0-9a-f-]{36}$/i.test(body.orderId)) throw new AdminError('Pedido inválido.', 400);
    const saxClientId = body.saxClientId === undefined || body.saxClientId === null || body.saxClientId === '' ? null : positiveInt(body.saxClientId, 'Cliente do SAX');
    const result = await sendOrder(body.orderId, saxClientId, session.user.id);
    await auditAdmin(session.user.id, 'sax-order-os', body.orderId);
    return adminResponse(result);
  } catch (error) { return producaoRouteError(error); }
}
