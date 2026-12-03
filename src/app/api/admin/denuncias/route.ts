import {getDatabase} from '@/lib/server/db';
import {adminError, adminResponse, requireAdmin} from '@/lib/server/admin-access';
export async function GET(request: Request) {
  try {
    await requireAdmin(request);
    return adminResponse({reports: (await getDatabase().query('SELECT id,protocol,name,status,created_at FROM zangraf_ip_reports ORDER BY created_at DESC LIMIT 200')).rows});
  } catch (error) { return adminError(error); }
}
