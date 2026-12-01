import 'server-only';
import {getDatabase} from './db';
import {
  isProductionStatus, PRODUCTION_LABELS, shouldAdvance, trackingCode, type ProductionStatus,
} from '@/lib/production-status';

type Queryable = {query(sql: string, params?: unknown[]): Promise<{rows: Record<string, unknown>[]; rowCount: number}>};
export type EventSource = 'cliente' | 'pagamento' | 'admin' | 'producao' | 'sistema';
export type OrderEvent = {
  id: string; kind: 'pedido' | 'producao' | 'entrega'; status: string; detail: string | null; localizador: string | null;
  source: EventSource; created_at: string; user_name?: string | null;
};

/**
 * Registra um passo na linha do tempo do pedido. Nunca derruba a operação principal:
 * se a tabela ainda não existir (banco sem a migração 003), apenas não registra.
 */
export async function recordOrderEvent(db: Queryable, event: {
  orderId: string; kind: 'pedido' | 'producao' | 'entrega'; status: string; source: EventSource;
  detail?: string | null; localizador?: string | null; userId?: string | null;
}) {
  try {
    await db.query('INSERT INTO zangraf_order_events(order_id,kind,status,detail,localizador,source,user_id) VALUES($1,$2,$3,$4,$5,$6,$7)', [
      event.orderId, event.kind, event.status.slice(0, 30), event.detail?.slice(0, 500) ?? null,
      event.localizador?.slice(0, 80) ?? null, event.source, event.userId ?? null,
    ]);
  } catch { /* sem a tabela de eventos: segue sem registrar */ }
}

/** Linha do tempo do pedido, do mais antigo ao mais novo. */
export async function orderTimeline(orderId: string, {withUsers = false} = {}): Promise<OrderEvent[]> {
  try {
    const result = await getDatabase().query(
      `SELECT CAST(e.id AS CHAR) AS id,e.kind,e.status,e.detail,e.localizador,e.source,e.created_at${withUsers ? ',u.name AS user_name' : ''}
       FROM zangraf_order_events e${withUsers ? ' LEFT JOIN `user` u ON u.id=e.user_id' : ''}
       WHERE e.order_id=$1 ORDER BY e.created_at,e.id`, [orderId]);
    return result.rows as OrderEvent[];
  } catch { return []; }
}

/**
 * Muda a situação do pedido na produção e registra na linha do tempo.
 * - Webhook e consulta da OS (force = false) só avançam; a equipe (force = true) pode corrigir para qualquer situação.
 * - Um código de rastreio novo também é registrado, mesmo sem mudar a situação. A equipe apaga o código com localizador ''.
 * - "Enviado" leva o pedido do site para "Enviado" quando ele já estava pago ou em produção.
 * Seguro com avisos simultâneos: cada gravação só vale se a situação lida ainda for a mesma; senão relê e decide de novo.
 * Devolve true se algo mudou.
 */
export async function setProductionStatus(db: Queryable, orderId: string, next: ProductionStatus, options: {
  source: EventSource; userId?: string | null; detail?: string | null; localizador?: unknown; force?: boolean;
}): Promise<boolean> {
  for (let attempt = 0; attempt < 5; attempt++) {
    const found = await db.query('SELECT status,production_status,sax_localizador FROM zangraf_orders WHERE id=$1', [orderId]);
    if (!found.rowCount) return false;
    const order = found.rows[0];
    const current = isProductionStatus(order.production_status) ? order.production_status : null;
    const stored = typeof order.sax_localizador === 'string' && order.sax_localizador ? order.sax_localizador : null;
    const clearTracking = Boolean(options.force && options.localizador === '' && stored);
    const localizador = trackingCode(options.localizador);
    const newTracking = Boolean(localizador && localizador !== stored);
    const advance = options.force ? current !== next : shouldAdvance(current, next);
    if (!advance && !newTracking && !clearTracking) return false;
    const tracking = clearTracking ? null : newTracking ? localizador : stored;
    // Condição otimista: só grava se ninguém mudou a situação nem o rastreio desde a leitura acima.
    const written = await db.query(
      `UPDATE zangraf_orders SET production_status=$2,production_status_at=${advance ? 'now(3)' : 'production_status_at'},sax_localizador=$3,updated_at=now(3)
       WHERE id=$1 AND production_status <=> $4 AND sax_localizador <=> $5`,
      [orderId, advance ? next : current, tracking, current, order.sax_localizador ?? null]);
    if (!written.rowCount) continue;
    await recordOrderEvent(db, {
      orderId, kind: 'producao', status: advance ? next : (current ?? next), source: options.source, userId: options.userId,
      detail: options.detail ?? (advance ? PRODUCTION_LABELS[next] : clearTracking ? 'Código de rastreio removido' : 'Código de rastreio atualizado'),
      localizador: newTracking ? localizador : null,
    });
    if (advance && next === 'ENVIADO') {
      const shipped = await db.query("UPDATE zangraf_orders SET status='shipped',updated_at=now(3) WHERE id=$1 AND status IN ('paid','production')", [orderId]);
      if (shipped.rowCount) await recordOrderEvent(db, {orderId, kind: 'pedido', status: 'shipped', source: options.source, userId: options.userId, detail: 'Enviado pela produção'});
    }
    return true;
  }
  throw new Error('A situação do pedido mudou várias vezes ao mesmo tempo. Tente de novo.');
}
