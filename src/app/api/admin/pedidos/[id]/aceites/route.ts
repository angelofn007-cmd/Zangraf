import {getDatabase} from '@/lib/server/db';
import {AdminError, adminError, adminResponse, requireAdmin} from '@/lib/server/admin-access';

/** Aceite do aviso de personalizado e aprovações de diagramação do pedido. */
export async function GET(request: Request, context: {params: Promise<{id: string}>}) {
  try {
    await requireAdmin(request);
    const {id} = await context.params;
    if (!/^[0-9a-f-]{36}$/i.test(id)) throw new AdminError('Pedido inválido.', 400);
    const db = getDatabase();
    const order = await db.query('SELECT user_id,items FROM zangraf_orders WHERE id=$1', [id]);
    if (!order.rowCount) throw new AdminError('Pedido não encontrado.', 404);
    const acceptance = await db.query('SELECT order_id,user_id,accepted,version,notice_text,accepted_at FROM zangraf_order_acceptances WHERE order_id=$1', [id]);
    const items: {layoutProjectId?: string}[] = Array.isArray(order.rows[0].items) ? order.rows[0].items : [];
    const projects = [...new Set(items.map(item => item.layoutProjectId).filter((value): value is string => typeof value === 'string'))];
    const marks = projects.map((_, index) => '$' + (index + 3)).join(',');
    const approvals = await db.query(`SELECT id,origin,user_id,project_id,project_version,approved_by,reference,approved_at FROM zangraf_layout_approvals
      WHERE order_id=$1${projects.length ? ` OR (origin='link' AND user_id=$2 AND project_id IN (${marks}))` : ''} ORDER BY approved_at`, projects.length ? [id, order.rows[0].user_id, ...projects] : [id]);
    return adminResponse({acceptance: acceptance.rows[0] ?? null, approvals: approvals.rows});
  } catch (error) { return adminError(error); }
}
