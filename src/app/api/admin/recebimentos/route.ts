import {getDatabase} from '@/lib/server/db';
import {AdminError, adminError, adminResponse, readAdminBody, requireAdmin} from '@/lib/server/admin-access';
import {deliverWhenPaid, recordReceipt, RECEIPT_METHODS, type ReceiptMethod} from '@/lib/server/receipts';

// O envio automático à produção roda depois da resposta, dentro do tempo desta função.
export const maxDuration = 300;

export async function POST(request: Request) {
  try {
    const session = await requireAdmin(request);
    const body = await readAdminBody(request);
    if (typeof body.orderId !== 'string' || !/^[0-9a-f-]{36}$/i.test(body.orderId)) throw new AdminError('Selecione um pedido válido.',400);
    if (typeof body.amountCents !== 'number' || !Number.isSafeInteger(body.amountCents) || body.amountCents <= 0 || body.amountCents > 100_000_000) throw new AdminError('Valor inválido.',400);
    if (typeof body.method !== 'string' || !RECEIPT_METHODS.includes(body.method as ReceiptMethod)) throw new AdminError('Forma de recebimento inválida.',400);
    if (typeof body.reference !== 'string' || body.reference.trim().length < 3 || body.reference.length > 160) throw new AdminError('Informe uma referência única do comprovante.',400);
    if (body.reference.trim().toLowerCase().startsWith('cielo:')) throw new AdminError('Pagamentos da Cielo entram sozinhos. Use outra referência.',400);
    const paidAt = typeof body.paidAt === 'string' ? new Date(body.paidAt) : new Date(NaN);
    if (!Number.isFinite(paidAt.getTime()) || paidAt.getTime() > Date.now() || paidAt.getUTCFullYear() < 2000) throw new AdminError('Informe a data em que o valor foi recebido.',400);
    let becamePaid = false;
    const client = await getDatabase().connect();
    try {
      await client.query('BEGIN');
      ({becamePaid} = await recordReceipt(client, {orderId: body.orderId, amountCents: body.amountCents, method: body.method as ReceiptMethod, reference: body.reference.trim(), paidAt, recordedBy: session.user.id, source: 'pagamento'}));
      await client.query("INSERT INTO zangraf_admin_audit(user_id,action,target_id) VALUES($1,'record-receipt',$2)",[session.user.id,body.orderId]);
      await client.query('COMMIT');
    } catch (error) { await client.query('ROLLBACK'); if ((error as {code?:string}).code === 'ER_DUP_ENTRY') throw new AdminError('Este comprovante já foi registrado.',409); throw error; } finally { client.release(); }
    const autoDelivery = deliverWhenPaid(body.orderId, becamePaid);
    return adminResponse({saved:true,autoDelivery},201);
  } catch (error) { return adminError(error); }
}
