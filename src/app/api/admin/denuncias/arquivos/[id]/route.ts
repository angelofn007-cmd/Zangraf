import {getDatabase} from '@/lib/server/db';
import {AdminError, adminError, requireAdmin} from '@/lib/server/admin-access';
import {getObject} from '@/lib/server/storage';
/** Evidência: só a equipe baixa, sempre como anexo, e o acesso fica no histórico. */
export async function GET(request: Request, context: {params: Promise<{id: string}>}) {
  try {
    const session = await requireAdmin(request); const {id} = await context.params;
    if (!/^[0-9a-f-]{36}$/i.test(id)) throw new AdminError('Arquivo inválido.', 400);
    const db = getDatabase();
    const found = await db.query('SELECT * FROM zangraf_ip_report_files WHERE id=$1', [id]);
    const object = found.rowCount ? await getObject(found.rows[0].pathname) : null;
    if (!object) throw new AdminError('Arquivo não encontrado.', 404);
    const file = found.rows[0];
    await db.query("INSERT INTO zangraf_ip_report_history(report_id,admin_id,action,reason) VALUES($1,$2,'evidência baixada',$3)", [file.report_id, session.user.id, file.filename]);
    return new Response(object.stream, {headers: {'Content-Type': file.content_type, 'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(file.filename)}`, 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, no-store'}});
  } catch (error) { return adminError(error); }
}
