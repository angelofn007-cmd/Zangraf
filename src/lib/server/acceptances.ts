import 'server-only';
import {randomUUID} from 'node:crypto';
import {PERSONALIZED_NOTICE_VERSION, personalizedNoticeText} from '@/lib/personalized-notice';

type Queryable = {query(sql: string, params?: unknown[]): Promise<{rows: Record<string, unknown>[]; rowCount: number}>};

/** Guarda o aceite do aviso. Repetir o envio do mesmo pedido mantém o primeiro registro. */
export async function recordOrderAcceptance(db: Queryable, orderId: string, userId: string) {
  await db.query('INSERT INTO zangraf_order_acceptances(order_id,user_id,accepted,version,notice_text) VALUES($1,$2,true,$3,$4) ON DUPLICATE KEY UPDATE order_id=order_id',
    [orderId, userId, PERSONALIZED_NOTICE_VERSION, personalizedNoticeText()]);
}

/** Guarda a aprovação de uma diagramação (versão e referência dos arquivos). */
export async function recordLayoutApproval(db: Queryable, approval: {
  origin: 'pedido' | 'link'; userId: string; orderId?: string | null; projectId: string; version: string; approvedBy: string; reference: Record<string, unknown>;
}) {
  await db.query('INSERT INTO zangraf_layout_approvals(id,origin,user_id,order_id,project_id,project_version,approved_by,reference) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',
    [randomUUID(), approval.origin, approval.userId, approval.orderId ?? null, approval.projectId, approval.version.slice(0, 60), approval.approvedBy.slice(0, 100), JSON.stringify(approval.reference)]);
}
