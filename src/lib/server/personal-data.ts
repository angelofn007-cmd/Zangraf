import 'server-only';
import {getDatabase} from './db';
import {AdminError} from './admin-access';
import {isAdmin} from './auth';
import {deleteObjects} from './storage';

/** Tudo o que o site guarda sobre a conta. Nunca inclui senha nem chaves de acesso. */
export async function exportPersonalData(userId: string) {
  const db = getDatabase();
  const all = async (sql: string) => (await db.query(sql, [userId])).rows;
  const [account, logins, profile, consents, orders, files, acceptances, approvals, shares, comments] = await Promise.all([
    all('SELECT id,name,email,emailVerified,image,createdAt,updatedAt FROM `user` WHERE id=$1'),
    all('SELECT providerId,createdAt FROM account WHERE userId=$1'),
    all('SELECT * FROM zangraf_customer_profiles WHERE user_id=$1'),
    all('SELECT kind,granted,version,source,created_at FROM zangraf_consents WHERE user_id=$1 ORDER BY id'),
    all('SELECT id,status,items,shipping_address,subtotal_cents,shipping_cents,total_cents,created_at,updated_at FROM zangraf_orders WHERE user_id=$1 ORDER BY created_at'),
    all('SELECT f.order_id,f.filename,f.size_bytes,f.verified,f.created_at FROM zangraf_order_files f JOIN zangraf_orders o ON o.id=f.order_id WHERE o.user_id=$1'),
    all('SELECT order_id,accepted,version,notice_text,accepted_at FROM zangraf_order_acceptances WHERE user_id=$1'),
    all('SELECT origin,order_id,project_id,project_version,approved_by,approved_at FROM zangraf_layout_approvals WHERE user_id=$1'),
    all('SELECT album_name,project_id,version,status,approved_by,approved_at,expires_at,created_at FROM zangraf_album_shares WHERE user_id=$1'),
    all('SELECT c.author,c.page,c.body,c.created_at FROM zangraf_album_comments c JOIN zangraf_album_shares s ON s.id=c.share_id WHERE s.user_id=$1'),
  ]);
  return {gerado_em: new Date().toISOString(), conta: account[0] ?? null, formas_de_login: logins, cadastro: profile[0] ?? null, consentimentos: consents, pedidos: orders, arquivos: files, aceites: acceptances, aprovacoes: approvals, links_de_aprovacao: shares, comentarios: comments,
    observacao: 'Álbuns ainda não enviados e o carrinho ficam só no seu navegador e não fazem parte deste arquivo.'};
}

/** Exclui a conta. Sem pedidos, apaga tudo; com pedidos, guarda só os pedidos e tira o nome e o e-mail da conta. */
export async function deleteAccount(userId: string): Promise<{keptOrders: boolean}> {
  if (await isAdmin(userId)) throw new AdminError('Contas da administração precisam sair da equipe antes de serem excluídas.', 409);
  const client = await getDatabase().connect();
  let blobs: string[] = [], keptOrders = false;
  try {
    await client.query('BEGIN');
    await client.query("SELECT GET_LOCK(CONCAT('zangraf-order:',$1),10)", [userId]);
    await client.query('SELECT id FROM `user` WHERE id=$1 FOR UPDATE', [userId]);
    const open = await client.query("SELECT 1 FROM zangraf_orders WHERE user_id=$1 AND status IN ('awaiting_payment','paid','production') LIMIT 1", [userId]);
    if (open.rowCount) throw new AdminError('Você tem um pedido em andamento. Aguarde a conclusão ou fale com a Zangraf para excluir a conta.', 409);
    const shares = await client.query('SELECT pages,pending FROM zangraf_album_shares WHERE user_id=$1', [userId]);
    blobs = shares.rows.flatMap(row => [...(row.pages || []), ...(row.pending?.pages || [])].map((page: {pathname?: string | null}) => page.pathname).filter((path): path is string => !!path));
    await client.query("UPDATE zangraf_orders SET status='cancelled',updated_at=now(3) WHERE user_id=$1 AND status='draft'", [userId]);
    keptOrders = (await client.query('SELECT 1 FROM zangraf_orders WHERE user_id=$1 LIMIT 1', [userId])).rowCount > 0;
    await client.query('DELETE FROM zangraf_album_shares WHERE user_id=$1', [userId]);
    await client.query('DELETE FROM zangraf_projects WHERE user_id=$1', [userId]);
    await client.query('DELETE FROM zangraf_customer_profiles WHERE user_id=$1', [userId]);
    await client.query('DELETE FROM zangraf_marketing_list WHERE user_id=$1', [userId]);
    await client.query("DELETE FROM zangraf_layout_approvals WHERE user_id=$1 AND order_id IS NULL", [userId]);
    await client.query('DELETE FROM session WHERE userId=$1', [userId]);
    await client.query('DELETE FROM account WHERE userId=$1', [userId]);
    if (keptOrders) await client.query("UPDATE `user` SET name='Conta excluída',email=CONCAT('excluida-',id,'@conta.invalid'),emailVerified=false,image=NULL,updatedAt=now(3) WHERE id=$1", [userId]);
    else await client.query('DELETE FROM `user` WHERE id=$1', [userId]);
    await client.query('COMMIT');
  } catch (error) { await client.query('ROLLBACK'); throw error; } finally { client.release(); }
  if (blobs.length) await deleteObjects(blobs).catch(error => console.error('Exclusão de conta: prévias não apagadas:', (error as Error).message));
  return {keptOrders};
}
