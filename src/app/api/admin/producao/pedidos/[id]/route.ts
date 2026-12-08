import {AdminError, adminResponse, readAdminBody, requireAdmin} from '@/lib/server/admin-access';
import {getDatabase} from '@/lib/server/db';
import {orderTimeline, recordOrderEvent, setProductionStatus} from '@/lib/server/order-events';
import {authorizeProduction, orderReadiness, refreshOrderFromSax} from '@/lib/server/producao/sync';
import {auditAdmin, producaoRouteError} from '@/lib/server/producao/admin-route';
import {isProductionStatus, PRODUCTION_LABELS} from '@/lib/production-status';
import {deliverOrder} from '@/lib/server/producao/delivery';

// "Enviar à produção" envia os JPGs pelo FTP: pode levar alguns minutos.
export const maxDuration = 300;

type Context = {params: Promise<{id: string}>};

async function orderId(context: Context) {
  const id = (await context.params).id;
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new AdminError('Pedido inválido.', 400);
  return id;
}

/** Acompanhamento do pedido: conferência para a produção, OS guardada e linha do tempo. */
export async function GET(_request: Request, context: Context) {
  try {
    await requireAdmin();
    const id = await orderId(context);
    const db = getDatabase();
    const [readiness, timeline, os] = await Promise.all([
      orderReadiness(id),
      orderTimeline(id, {withUsers: true}),
      db.query('SELECT os,pedido_id,cliente_codigo,cliente_nome,contrato,status,status_descricao,situacao,data_cadastro,previsao_entrega,total_geral FROM zangraf_sax_os WHERE order_id=$1 ORDER BY criado_em DESC LIMIT 1', [id]),
    ]);
    const [produtos, delivery, files] = await Promise.all([
      os.rowCount ? db.query('SELECT codigo,descricao,quantidade,unitario,total,op,id_item FROM zangraf_sax_os_produtos WHERE os=$1 ORDER BY id', [os.rows[0].os]).then(r => r.rows) : [],
      db.query('SELECT delivery_status,delivery_error,delivery_attempts,delivery_at,delivery_lock_until > now(3) AS busy FROM zangraf_orders WHERE id=$1', [id]).then(r => r.rows[0] ?? null),
      db.query('SELECT filename,ftp_path,delivered_at,blob_deleted_at,size_bytes FROM zangraf_order_files WHERE order_id=$1 ORDER BY item_key,filename', [id]).then(r => r.rows),
    ]);
    return adminResponse({readiness, timeline, os: os.rows[0] ?? null, produtos, delivery: delivery ? {...delivery, busy: Boolean(Number(delivery.busy))} : null, files});
  } catch (error) { return producaoRouteError(error); }
}

/**
 * action "atualizar": consulta a OS na produção.
 * action "autorizar": libera a produção sem o pagamento integral (motivo obrigatório).
 * action "situacao": a equipe define a situação na produção e/ou o código de rastreio.
 */
export async function PATCH(request: Request, context: Context) {
  try {
    const session = await requireAdmin(request);
    const id = await orderId(context);
    const body = await readAdminBody(request);
    if (body.action === 'atualizar') {
      const result = await refreshOrderFromSax(id, session.user.id);
      await auditAdmin(session.user.id, 'sax-order-refresh', id);
      return adminResponse(result);
    }
    if (body.action === 'autorizar') {
      // Libera a produção sem o pagamento integral. O envio continua pelo botão "Enviar à produção".
      await authorizeProduction(id, session.user.id, typeof body.reason === 'string' ? body.reason : '');
      await auditAdmin(session.user.id, 'production-authorize', id);
      return adminResponse({ok: true});
    }
    if (body.action === 'entregar') {
      // Gera a OS (se faltar) e envia os JPGs ao FTP. Confere o pagamento de novo antes de qualquer envio.
      const result = await deliverOrder(id, {userId: session.user.id});
      await auditAdmin(session.user.id, 'sax-order-deliver', id);
      return adminResponse(result, result.status === 'erro' ? 409 : 200);
    }
    if (body.action !== 'situacao') throw new AdminError('Ação inválida.', 400);
    if (!isProductionStatus(body.status)) throw new AdminError('Escolha uma situação válida.', 400);
    if (body.localizador !== undefined && body.localizador !== null && (typeof body.localizador !== 'string' || body.localizador.length > 80)) throw new AdminError('Código de rastreio inválido.', 400);
    if (body.note !== undefined && (typeof body.note !== 'string' || body.note.length > 300)) throw new AdminError('Observação muito longa (até 300 caracteres).', 400);
    const db = getDatabase();
    const found = await db.query('SELECT 1 FROM zangraf_orders WHERE id=$1', [id]);
    if (!found.rowCount) throw new AdminError('Pedido não encontrado.', 404);
    const note = typeof body.note === 'string' && body.note.trim() ? body.note.trim() : null;
    const changed = await setProductionStatus(db, id, body.status, {
      source: 'admin', userId: session.user.id, force: true, localizador: body.localizador,
      detail: note ? `${PRODUCTION_LABELS[body.status]} · ${note}` : `${PRODUCTION_LABELS[body.status]} (definido pela equipe)`,
    });
    // Mesma situação, mas com observação: entra na linha do tempo como anotação.
    if (!changed && note) await recordOrderEvent(db, {orderId: id, kind: 'producao', status: body.status, source: 'admin', userId: session.user.id, detail: `Anotação: ${note}`});
    await auditAdmin(session.user.id, 'order-production-' + body.status, id);
    return adminResponse({saved: true, changed});
  } catch (error) { return producaoRouteError(error); }
}
