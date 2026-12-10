import 'server-only';
import {after} from 'next/server';
import {AdminError} from './admin-access';
import type {DbClient} from './db';
import {recordOrderEvent, type EventSource} from './order-events';
import {producaoConfigured} from './producao/client';
import {deliverOrder} from './producao/delivery';
import {autoDeliveryEnabled} from './producao/ftp-config';

export type ReceiptMethod = 'pix' | 'transfer' | 'card' | 'cash' | 'other';
export const RECEIPT_METHODS: readonly ReceiptMethod[] = ['pix', 'transfer', 'card', 'cash', 'other'];
const METHOD_NAMES: Record<ReceiptMethod, string> = {pix: 'Pix', transfer: 'Transferência', card: 'Cartão', cash: 'Dinheiro', other: 'Outro'};
const brl = (cents: number) => (cents / 100).toLocaleString('pt-BR', {style: 'currency', currency: 'BRL'});

/** Saldo do pedido: total, já recebido e o que falta. */
export async function orderBalance(db: Pick<DbClient, 'query'>, orderId: string) {
  const amount = await db.query('SELECT CAST(COALESCE(SUM(amount_cents),0) AS CHAR) AS total FROM zangraf_receipts WHERE order_id=$1', [orderId]);
  return Number(amount.rows[0].total);
}

/**
 * Grava um recebimento dentro de uma transação já aberta (BEGIN feito por quem chama) e, se o valor completa
 * o pedido, marca como pago. Usado pela equipe no painel e pela confirmação da Cielo.
 * Devolve o id do recebimento e se o pedido acabou de ficar pago (para enviar à produção depois da resposta).
 */
export async function recordReceipt(client: DbClient, input: {
  orderId: string; amountCents: number; method: ReceiptMethod; reference: string; paidAt: Date;
  recordedBy: string | null; source: EventSource; detail?: string;
}): Promise<{receiptId: string; becamePaid: boolean}> {
  const order = await client.query('SELECT total_cents,status FROM zangraf_orders WHERE id=$1 FOR UPDATE', [input.orderId]);
  if (!order.rowCount) throw new AdminError('Pedido não encontrado.', 404);
  if (!['awaiting_payment', 'paid', 'production', 'shipped'].includes(order.rows[0].status) || order.rows[0].total_cents === null) throw new AdminError('Este pedido não pode receber um pagamento.', 409);
  const received = await orderBalance(client, input.orderId);
  const total = Number(order.rows[0].total_cents);
  if (received + input.amountCents > total) throw new AdminError('O valor supera o saldo do pedido. Confira os recebimentos já registrados.', 409);
  const duplicate = await client.query('SELECT id FROM zangraf_receipts WHERE reference=$1', [input.reference]);
  if (duplicate.rowCount) throw new AdminError('Este comprovante já foi registrado.', 409);
  const receiptId = crypto.randomUUID();
  await client.query('INSERT INTO zangraf_receipts(id,order_id,amount_cents,method,reference,paid_at,recorded_by) VALUES($1,$2,$3,$4,$5,$6,$7)', [receiptId, input.orderId, input.amountCents, input.method, input.reference, input.paidAt, input.recordedBy]);
  await recordOrderEvent(client, {orderId: input.orderId, kind: 'pedido', status: 'receipt', source: input.source, userId: input.recordedBy, detail: input.detail ?? `Recebido ${brl(input.amountCents)} (${METHOD_NAMES[input.method]})`});
  let becamePaid = false;
  if (received + input.amountCents === total && order.rows[0].status === 'awaiting_payment') {
    await client.query("UPDATE zangraf_orders SET status='paid',updated_at=now() WHERE id=$1", [input.orderId]);
    becamePaid = true;
    await recordOrderEvent(client, {orderId: input.orderId, kind: 'pedido', status: 'paid', source: input.source, userId: input.recordedBy, detail: 'Pagamento confirmado'});
  }
  return {receiptId, becamePaid};
}

/**
 * Pedido pago por inteiro: segue sozinho para a produção (OS + JPGs) depois da resposta, se o envio automático
 * estiver ligado. deliverOrder confere de novo o pagamento no banco antes de enviar qualquer dado.
 */
export function deliverWhenPaid(orderId: string, becamePaid: boolean) {
  const autoDelivery = becamePaid && autoDeliveryEnabled(process.env) && producaoConfigured();
  if (autoDelivery) after(() => deliverOrder(orderId).then(() => undefined, () => undefined));
  return autoDelivery;
}
