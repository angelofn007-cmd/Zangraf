import 'server-only';
import {deleteObjects} from './storage';
import {getDatabase} from './db';
import {recordOrderEvent} from './order-events';

/** Pedido começado e nunca enviado: cancelado depois deste prazo sem nenhum envio de arquivo. */
export const DRAFT_DAYS = 30;
/** Pedido cancelado: os JPGs só são apagados depois deste prazo. */
export const CANCELLED_DAYS = 7;

export const cleanupEnabled = (env: Record<string, string | undefined>) => !/^n[aã]o$/i.test(env.LIMPEZA_ARQUIVOS?.trim() ?? '');

/** Só pedidos com JPGs, sem pagamento nenhum e parados há DRAFT_DAYS. */
const DRAFT_WHERE = `o.status='draft' AND o.updated_at < now(3) - INTERVAL ${DRAFT_DAYS} DAY
  AND EXISTS (SELECT 1 FROM zangraf_order_files f WHERE f.order_id=o.id)
  AND NOT EXISTS (SELECT 1 FROM zangraf_order_files f WHERE f.order_id=o.id AND f.token_expires_at > now(3) - INTERVAL ${DRAFT_DAYS} DAY)
  AND NOT EXISTS (SELECT 1 FROM zangraf_receipts r WHERE r.order_id=o.id)`;

/** Nunca inclui pedido pago, em produção, com OS ou com JPG já entregue. */
const FILE_WHERE = `o.status='cancelled' AND o.updated_at < now(3) - INTERVAL ${CANCELLED_DAYS} DAY AND o.sax_os IS NULL
  AND f.blob_deleted_at IS NULL AND f.delivered_at IS NULL
  AND (f.token_expires_at IS NULL OR f.token_expires_at < now(3) - INTERVAL 1 DAY)
  AND NOT EXISTS (SELECT 1 FROM zangraf_receipts r WHERE r.order_id=o.id)`;

export type CleanupResult = {cancelled: number; files: number; failed: number; simulated: boolean};

/**
 * Limpeza dos JPGs de pedidos abandonados. Primeiro cancela o rascunho parado (o que já bloqueia novos envios);
 * os arquivos só saem do armazenamento na segunda etapa, dias depois. `simulate` conta sem mudar nada.
 */
export async function cleanupFiles({simulate = false, maxOrders = 100, maxFiles = 2000} = {}): Promise<CleanupResult> {
  const db = getDatabase();
  const result: CleanupResult = {cancelled: 0, files: 0, failed: 0, simulated: simulate};
  const drafts = await db.query(`SELECT o.id FROM zangraf_orders o WHERE ${DRAFT_WHERE} ORDER BY o.updated_at LIMIT ${Number(maxOrders)}`);
  const stored = await db.query(`SELECT f.id,f.order_id,f.pathname FROM zangraf_order_files f JOIN zangraf_orders o ON o.id=f.order_id WHERE ${FILE_WHERE} ORDER BY o.updated_at,f.id LIMIT ${Number(maxFiles)}`);
  if (simulate) return {...result, cancelled: drafts.rowCount, files: stored.rowCount};

  for (const {id} of drafts.rows) {
    const client = await db.connect();
    try {
      await client.query('BEGIN');
      // Trava o pedido e confere tudo de novo: o cliente pode ter voltado agora.
      const locked = await client.query(`SELECT o.id FROM zangraf_orders o WHERE o.id=$1 AND ${DRAFT_WHERE} FOR UPDATE`, [id]);
      if (locked.rowCount) {
        await client.query("UPDATE zangraf_orders SET status='cancelled',updated_at=now(3) WHERE id=$1 AND status='draft'", [id]);
        await recordOrderEvent(client, {orderId: id, kind: 'pedido', status: 'cancelled', source: 'sistema', detail: `Cancelado: o envio dos arquivos ficou parado por ${DRAFT_DAYS} dias`});
        result.cancelled++;
      }
      await client.query('COMMIT');
    } catch (error) { await client.query('ROLLBACK').catch(() => undefined); throw error; }
    finally { client.release(); }
  }

  for (let start = 0; start < stored.rows.length; start += 10) {
    await Promise.all(stored.rows.slice(start, start + 10).map(async file => {
      try {
        // Só arquivos de pedidos: nunca catálogo nem prévias.
        if (!String(file.pathname).startsWith(`orders/${file.order_id}/`)) throw new Error('Caminho inesperado.');
        await deleteObjects(file.pathname);
        await db.query('UPDATE zangraf_order_files SET blob_deleted_at=now(3) WHERE id=$1', [file.id]);
        result.files++;
      } catch { result.failed++; }
    }));
  }
  return result;
}
