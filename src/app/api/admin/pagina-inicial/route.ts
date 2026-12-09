import {getDatabase} from '@/lib/server/db';
import {AdminError, adminError, adminResponse, readAdminBody, requireAdmin} from '@/lib/server/admin-access';
import type {Product} from '@/lib/products';

/** Página inicial (aba Conteúdo): os três produtos do carrossel do topo, com a foto de cada um, e a lista de destaques.
 *  Grava tudo de uma vez: limpa as marcações antigas e marca as novas, numa transação. */
type FanChoice = {id: string; image?: string} | null;
const validId = (id: unknown): id is string => typeof id === 'string' && /^[a-zA-Z0-9_-]{1,80}$/.test(id);

export async function PUT(request: Request) {
  try {
    const session = await requireAdmin(request);
    const body = await readAdminBody(request);
    const fan = body.fan as FanChoice[], featured = body.featured as string[];
    if (!Array.isArray(fan) || fan.length !== 3 || fan.some(choice => choice !== null && (typeof choice !== 'object' || !validId(choice.id) || (choice.image !== undefined && typeof choice.image !== 'string')))) throw new AdminError('Carrossel inválido.', 400);
    if (!Array.isArray(featured) || featured.length > 12 || !featured.every(validId)) throw new AdminError('Destaques inválidos.', 400);
    const fanIds = fan.flatMap(choice => choice ? [choice.id] : []);
    if (new Set(fanIds).size !== fanIds.length) throw new AdminError('O mesmo produto aparece duas vezes no carrossel.', 400);
    if (new Set(featured).size !== featured.length) throw new AdminError('O mesmo produto aparece duas vezes nos destaques.', 400);
    const client = await getDatabase().connect();
    try {
      await client.query('BEGIN');
      const ids = [...new Set([...fanIds, ...featured])];
      const rows = ids.length ? (await client.query(`SELECT id,data FROM zangraf_products WHERE id IN (${ids.map((_, i) => '$' + (i + 1)).join(',')}) FOR UPDATE`, ids)).rows : [];
      const found = new Map(rows.map(row => [row.id as string, row.data as Product]));
      const missing = ids.find(id => !found.has(id));
      if (missing) throw new AdminError('Produto não encontrado: ' + missing + '.', 404);
      for (const choice of fan) {
        if (!choice?.image) continue;
        const product = found.get(choice.id)!;
        if (![product.imageUrl, ...(product.imageUrls ?? [])].includes(choice.image)) throw new AdminError('A foto escolhida não é de “' + product.name + '”.', 400);
      }
      await client.query("UPDATE zangraf_products SET data=JSON_REMOVE(data,'$.homeFan','$.homeFanImage','$.homeFeatured'),updated_at=now(3) WHERE JSON_EXTRACT(data,'$.homeFan') IS NOT NULL OR JSON_EXTRACT(data,'$.homeFanImage') IS NOT NULL OR JSON_EXTRACT(data,'$.homeFeatured') IS NOT NULL");
      for (const [index, choice] of fan.entries()) {
        if (!choice) continue;
        if (choice.image) await client.query("UPDATE zangraf_products SET data=JSON_SET(data,'$.homeFan',$1,'$.homeFanImage',$2),updated_at=now(3) WHERE id=$3", [index + 1, choice.image, choice.id]);
        else await client.query("UPDATE zangraf_products SET data=JSON_SET(data,'$.homeFan',$1),updated_at=now(3) WHERE id=$2", [index + 1, choice.id]);
      }
      for (const [index, id] of featured.entries()) await client.query("UPDATE zangraf_products SET data=JSON_SET(data,'$.homeFeatured',$1),updated_at=now(3) WHERE id=$2", [index + 1, id]);
      await client.query("INSERT INTO zangraf_admin_audit(user_id,action,target_id) VALUES($1,'save-home',$2)", [session.user.id, 'pagina-inicial']);
      await client.query('COMMIT');
    } catch (error) { await client.query('ROLLBACK'); throw error; } finally { client.release(); }
    return adminResponse({fan, featured});
  } catch (error) { return adminError(error); }
}
