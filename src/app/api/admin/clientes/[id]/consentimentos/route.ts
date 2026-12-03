import {getDatabase} from '@/lib/server/db';
import {AdminError, adminError, adminResponse, requireAdmin} from '@/lib/server/admin-access';
import {consentHistory} from '@/lib/server/consents';

export async function GET(request: Request, context: {params: Promise<{id: string}>}) {
  try {
    await requireAdmin(request);
    const {id} = await context.params;
    if (!/^[-\w]{1,64}$/.test(id)) throw new AdminError('Cliente inválido.', 400);
    const list = await getDatabase().query('SELECT subscribed,updated_at FROM zangraf_marketing_list WHERE user_id=$1', [id]);
    return adminResponse({history: await consentHistory(id), marketing: list.rows[0]?.subscribed === true});
  } catch (error) { return adminError(error); }
}
