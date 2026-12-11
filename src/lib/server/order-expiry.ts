import 'server-only';
import {UNPAID_DAYS} from '@/lib/order-expiry';
import {getDatabase} from './db';
import {recordOrderEvent} from './order-events';

/**
 * Pedido salvo e não pago há UNPAID_DAYS dias: sem nenhum recebimento, sem OS e sem tentativa de pagamento
 * no último dia (um Pix ou cartão ainda em confirmação nunca é cancelado no meio).
 */
const UNPAID_WHERE = `o.status IN ('draft','awaiting_payment') AND o.created_at < now(3) - INTERVAL ${UNPAID_DAYS} DAY AND o.sax_os IS NULL
  AND NOT EXISTS (SELECT 1 FROM zangraf_receipts r WHERE r.order_id=o.id)
  AND NOT EXISTS (SELECT 1 FROM zangraf_cielo_payments p WHERE p.order_id=o.id AND p.created_at > now(3) - INTERVAL 1 DAY)`;

/** Cancela os pedidos não pagos no prazo (somem de Meus pedidos; os JPGs saem depois, pela limpeza dos cancelados). */
export async function expireUnpaidOrders({simulate = false, maxOrders = 200} = {}) {
  const db = getDatabase();
  const found = await db.query(`SELECT o.id FROM zangraf_orders o WHERE ${UNPAID_WHERE} ORDER BY o.created_at LIMIT ${Number(maxOrders)}`);
  if (simulate) return {expired: found.rowCount ?? 0};
  let expired = 0;
  for (const {id} of found.rows) {
    const client = await db.connect();
    try {
      await client.query('BEGIN');
      // Trava e confere de novo: o pagamento pode ter chegado agora.
      const locked = await client.query(`SELECT o.id FROM zangraf_orders o WHERE o.id=$1 AND ${UNPAID_WHERE} FOR UPDATE`, [id]);
      if (locked.rowCount) {
        await client.query("UPDATE zangraf_orders SET status='cancelled',updated_at=now(3) WHERE id=$1 AND status IN ('draft','awaiting_payment')", [id]);
        await recordOrderEvent(client, {orderId: id, kind: 'pedido', status: 'cancelled', source: 'sistema', detail: `Cancelado: não foi pago em ${UNPAID_DAYS} dias`});
        expired++;
      }
      await client.query('COMMIT');
    } catch (error) { await client.query('ROLLBACK').catch(() => undefined); throw error; }
    finally { client.release(); }
  }
  return {expired};
}
