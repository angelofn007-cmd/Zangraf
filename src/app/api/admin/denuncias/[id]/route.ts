import {getDatabase} from '@/lib/server/db';
import {AdminError, adminError, adminResponse, readAdminBody, requireAdmin} from '@/lib/server/admin-access';
import {isReportStatus} from '@/lib/ip-reports';
type Context = {params: Promise<{id: string}>};
async function reportId(context: Context) { const {id} = await context.params; if (!/^[0-9a-f-]{36}$/i.test(id)) throw new AdminError('Denúncia inválida.', 400); return id; }

export async function GET(request: Request, context: Context) {
  try {
    const session = await requireAdmin(request); const id = await reportId(context); const db = getDatabase();
    const report = await db.query('SELECT * FROM zangraf_ip_reports WHERE id=$1', [id]);
    if (!report.rowCount) throw new AdminError('Denúncia não encontrada.', 404);
    await db.query("INSERT INTO zangraf_ip_report_history(report_id,admin_id,action) VALUES($1,$2,'denúncia aberta')", [id, session.user.id]);
    const [files, history] = await Promise.all([
      db.query('SELECT id,filename,size_bytes FROM zangraf_ip_report_files WHERE report_id=$1', [id]),
      db.query('SELECT CAST(h.id AS CHAR) AS id,h.action,h.from_status,h.to_status,h.reason,h.created_at,u.name AS admin FROM zangraf_ip_report_history h LEFT JOIN `user` u ON u.id=h.admin_id WHERE h.report_id=$1 ORDER BY h.id DESC', [id]),
    ]);
    return adminResponse({report: report.rows[0], files: files.rows, history: history.rows});
  } catch (error) { return adminError(error); }
}
/** Muda a situação. A justificativa é obrigatória e nada é removido do site por aqui. */
export async function PATCH(request: Request, context: Context) {
  try {
    const session = await requireAdmin(request); const id = await reportId(context); const body = await readAdminBody(request);
    const reason = typeof body.reason === 'string' ? body.reason.trim() : '';
    if (!isReportStatus(body.status)) throw new AdminError('Situação inválida.', 400);
    if (reason.length < 5 || reason.length > 3000) throw new AdminError('Escreva a justificativa da decisão.', 400);
    const client = await getDatabase().connect();
    try {
      await client.query('BEGIN');
      const found = await client.query('SELECT status FROM zangraf_ip_reports WHERE id=$1 FOR UPDATE', [id]);
      if (!found.rowCount) throw new AdminError('Denúncia não encontrada.', 404);
      await client.query('UPDATE zangraf_ip_reports SET status=$2,updated_at=now(3) WHERE id=$1', [id, body.status]);
      await client.query("INSERT INTO zangraf_ip_report_history(report_id,admin_id,action,from_status,to_status,reason) VALUES($1,$2,'situação alterada',$3,$4,$5)", [id, session.user.id, found.rows[0].status, body.status, reason]);
      await client.query('COMMIT');
    } catch (error) { await client.query('ROLLBACK'); throw error; } finally { client.release(); }
    return adminResponse({saved: true});
  } catch (error) { return adminError(error); }
}
