import 'server-only';
import {createHash} from 'node:crypto';
import {deleteObjects, getObject} from '../storage';
import sharp from 'sharp';
import {getDatabase} from '../db';
import {recordOrderEvent} from '../order-events';
import {producao} from './client';
import {FtpDeliveryError, openFtp, type FtpTransport} from './ftp';
import {buildFtpFolder, deleteTemporaryEnabled, mioloNumbers, parseFtpConfig, productionPath, sizeFolderName, type FtpConfig} from './ftp-config';
import {laminaCodeFor, type SiteOrderItem} from './mappers';
import {assertPaid, errorInfo, listProductMaps, logSax, refreshOrderFromSax, sendOrder, SyncError} from './sync';
import {expectedPrintFiles} from '@/lib/order-rules';

/**
 * Entrega do pedido à produção, depois do pagamento integral:
 *   1. confere de novo o pagamento no banco (nada vindo do cliente vale como prova);
 *   2. gera a OS (POST /os, chave_integracao = id do pedido: nunca duplica);
 *   3. envia cada JPG de impressão (1 capa + 1 por lâmina aberta) ao FTP da produção, conferindo
 *      formato, medidas em pixels, tamanho e SHA-256, e registra com POST /upload_ftp;
 *   4. apaga a cópia temporária e guarda no banco o caminho de cada JPG no FTP.
 * Só um envio por pedido de cada vez (trava com prazo no próprio pedido). Pode ser repetido sem risco:
 * o que já foi entregue não sobe de novo. Se o tempo da função acabar, para no meio e continua depois.
 */
export type DeliveryResult = {status: 'enviado' | 'parcial' | 'erro' | 'ocupado' | 'ja-enviado'; message: string; os?: number | null; enviados?: number; total?: number};

const LOCK_MINUTES = 10;
const DEFAULT_BUDGET_MS = 200_000;

export const getFtpConfig = (): FtpConfig | null => parseFtpConfig(process.env);

type FileRow = {
  id: string; item_key: string; filename: string; pathname: string; size_bytes: number; width_px: number; height_px: number;
  verified: number | boolean; ftp_path: string | null; delivered_at: string | null; blob_deleted_at: string | null;
};

export async function deliverOrder(orderId: string, {userId = null, budgetMs = DEFAULT_BUDGET_MS, transport}: {
  userId?: string | null; budgetMs?: number; transport?: (config: FtpConfig) => Promise<FtpTransport>;
} = {}): Promise<DeliveryResult> {
  if (!/^[0-9a-f-]{36}$/i.test(orderId)) throw new SyncError('Pedido inválido.');
  const db = getDatabase();
  const started = Date.now();
  const lease = await db.query(`UPDATE zangraf_orders SET delivery_status='enviando',delivery_lock_until=now(3) + INTERVAL ${LOCK_MINUTES} MINUTE,
      delivery_attempts=delivery_attempts+1,delivery_at=now(3)
    WHERE id=$1 AND (delivery_lock_until IS NULL OR delivery_lock_until < now(3)) AND (delivery_status IS NULL OR delivery_status <> 'enviado')`, [orderId]);
  if (!lease.rowCount) {
    const found = await db.query('SELECT delivery_status,sax_os FROM zangraf_orders WHERE id=$1', [orderId]);
    if (!found.rowCount) throw new SyncError('Pedido não encontrado.', 404);
    if (found.rows[0].delivery_status === 'enviado') return {status: 'ja-enviado', message: 'Este pedido já foi entregue à produção.', os: found.rows[0].sax_os ?? null};
    return {status: 'ocupado', message: 'O envio deste pedido já está em andamento. Aguarde alguns minutos.'};
  }
  let ftp: FtpTransport | null = null;
  let os: number | null = null;
  try {
    const found = await db.query('SELECT id,status,total_cents,items,sax_os FROM zangraf_orders WHERE id=$1', [orderId]);
    const order = found.rows[0];
    if (order.status === 'cancelled') throw new SyncError('Pedido cancelado não vai para a produção.', 409);
    // 1. Pagamento integral conferido de novo no banco, no momento do envio.
    await assertPaid(orderId, order.status, order.total_cents);
    const items = (Array.isArray(order.items) ? order.items : []) as (SiteOrderItem & {id: string; productionModel?: Parameters<typeof expectedPrintFiles>[2]})[];

    // 2. Arquivos conferidos ANTES de abrir a OS: exatamente os esperados, todos conferidos no recebimento.
    //    Assim a produção nunca recebe uma OS de um pedido que não pode ser impresso.
    const files = (await db.query('SELECT id,item_key,filename,pathname,size_bytes,width_px,height_px,verified,ftp_path,delivered_at,blob_deleted_at FROM zangraf_order_files WHERE order_id=$1 ORDER BY item_key,filename', [orderId])).rows as FileRow[];
    let expected = 0;
    for (const item of items) {
      if (!item.product) throw new SyncError('Um item do pedido não tem os dados do produto. Confira o pedido antes de mandar à produção.', 409);
      expected += expectedPrintFiles(item.product as never, item.configuration as never, item.productionModel).length;
    }
    const verified = files.filter(file => Number(file.verified)).length;
    if (files.length !== expected || verified !== files.length) throw new SyncError(`Os JPGs do pedido estão incompletos: ${verified} conferido(s) de ${expected} esperado(s). Nada foi enviado à produção.`, 409);

    // 3. OS (idempotente pela chave de integração).
    os = order.sax_os ? Number(order.sax_os) : null;
    if (!os) {
      const created = await sendOrder(orderId, null, userId);
      os = Number(created.os);
    }
    if (!files.length) return await finish(orderId, os, 0, userId);

    const config = getFtpConfig();
    if (!config) throw new SyncError(`OS ${os} gerada. Falta configurar o FTP da produção (PRODUCAO_FTP_HOST, PRODUCAO_FTP_USUARIO e PRODUCAO_FTP_SENHA) para enviar os ${files.length} JPGs.`, 503);

    // Pasta do pedido e, dentro dela, a estrutura da XKey: <tamanho>/CAPA/<miolo>.jpg e <tamanho>/MIOLO/<miolo>/<lâmina>.jpg.
    // Os miolos são numerados 001, 002… dentro de cada tamanho, na ordem dos itens do pedido (sempre igual, então
    // reenviar grava nos mesmos lugares). A produção conta os JPGs: a OS pede lâminas × quantidade e 1 capa por
    // álbum, então um item com quantidade 2 vira dois miolos com os mesmos arquivos.
    const root = buildFtpFolder(config.folderTemplate, {os: os!, pedido: orderId.slice(0, 8).toUpperCase()});
    let itemIds = await osItems(os);
    const maps = await listProductMaps();
    const laminaCode = (item: SiteOrderItem) => laminaCodeFor(maps, item);
    if (config.register && items.some(item => { const code = laminaCode(item); return code && !itemIds.get(code); })) {
      await refreshOrderFromSax(orderId, userId).catch(() => undefined);
      itemIds = await osItems(os);
    }
    const withFiles = items.map(item => ({item, own: files.filter(file => file.item_key === item.id)})).filter(entry => entry.own.length);
    const sizes = withFiles.map(({item}) => sizeFolderName(item.configuration?.size));
    const numbers = mioloNumbers(withFiles.map(({item}, i) => ({size: sizes[i], copies: Number(item.quantity)})));
    const albums = new Map<string, {size: string; idItem: number | null; files: (FileRow & {targets: {folder: string; name: string}[]})[]}>();
    withFiles.forEach(({item, own}, i) => {
      const size = sizes[i];
      const codigo = laminaCode(item);
      const idItem = codigo ? itemIds.get(codigo) ?? null : null;
      if (config.register && !idItem) throw new SyncError(`A produção não informou o id_item da lâmina (código ${codigo ?? '?'}) na OS ${os}. Ele é preciso para registrar o envio (POST /upload_ftp). Confirme com a Zangraf.`, 409);
      albums.set(item.id!, {size, idItem, files: own.map(file => ({...file, targets: numbers[i].map(miolo => {
        const where = productionPath(file.filename, size, miolo);
        return {folder: `${root}/${where.folder}`, name: where.name};
      })}))});
    });
    if ([...albums.values()].reduce((sum, album) => sum + album.files.length, 0) !== files.length) throw new SyncError('Há arquivos que não pertencem a nenhum item do pedido.', 409);

    // 4. Envio ao FTP, arquivo por arquivo (o que já foi entregue não sobe de novo).
    const before = files.filter(file => file.delivered_at).length;
    let sent = before;
    for (const album of albums.values()) {
      for (const file of album.files) {
        if (file.delivered_at) continue;
        if (Date.now() - started > budgetMs) return await partial(orderId, os, sent, files.length, sent > before);
        if (file.blob_deleted_at) throw new SyncError(`A cópia temporária de ${file.filename} já foi apagada e o arquivo não consta como entregue. Peça ao cliente para reenviar o pedido.`, 409);
        const data = await readTemporary(file);
        ftp ??= await (transport ?? openFtp)(config);
        // Todas as cópias antes de marcar o arquivo como entregue; se parar no meio, a próxima tentativa regrava todas.
        for (const target of file.targets) await ftp.upload(target.folder, target.name, data.bytes);
        const path = `${file.targets[0].folder}/${file.targets[0].name}` + (file.targets.length > 1 ? ` (+${file.targets.length - 1} cópia${file.targets.length > 2 ? 's' : ''})` : '');
        await db.query('UPDATE zangraf_order_files SET ftp_path=$2,sha256=$3,delivered_at=now(3) WHERE id=$1', [file.id, path, data.sha256]);
        file.delivered_at = new Date().toISOString(); file.ftp_path = path; (file as FileRow & {sha256?: string}).sha256 = data.sha256;
        sent++;
      }
    }
    ftp?.close(); ftp = null;

    // 5. Registro na produção (POST /upload_ftp/<id_item>/<tipo>) de cada álbum, só com PRODUCAO_FTP_REGISTRAR=sim.
    //    Nomes relativos à pasta do tamanho (CAPA/001.jpg, MIOLO/001/001.jpg).
    if (config.register) {
      const stored = new Map((await db.query('SELECT id,sha256,size_bytes FROM zangraf_order_files WHERE order_id=$1', [orderId])).rows.map(row => [String(row.id), row]));
      for (const album of albums.values()) {
        await producao.registrarUploadFtp(album.idItem!, config.tipo, {
          pasta: `${root}/${album.size}`,
          arquivos: album.files.flatMap(file => file.targets.map(target => ({nome: `${target.folder}/${target.name}`.slice(`${root}/${album.size}/`.length), bytes: Number(stored.get(file.id)?.size_bytes ?? 0), sha256: String(stored.get(file.id)?.sha256 ?? '')}))),
        });
      }
    }

    // 6. Cópia temporária apagada só depois de tudo entregue e registrado.
    if (deleteTemporaryEnabled(process.env)) {
      const pending = files.filter(file => !file.blob_deleted_at);
      if (pending.length) {
        await deleteObjects(pending.map(file => file.pathname));
        await db.query(`UPDATE zangraf_order_files SET blob_deleted_at=now(3) WHERE order_id=$1 AND delivered_at IS NOT NULL AND blob_deleted_at IS NULL`, [orderId]);
      }
    }
    return await finish(orderId, os, files.length, userId);
  } catch (error) {
    ftp?.close();
    const message = deliveryMessage(error);
    await db.query("UPDATE zangraf_orders SET delivery_status='erro',delivery_error=$2,delivery_lock_until=NULL,delivery_at=now(3) WHERE id=$1", [orderId, message.slice(0, 500)]).catch(() => undefined);
    await recordOrderEvent(db, {orderId, kind: 'entrega', status: 'erro', source: userId ? 'admin' : 'sistema', userId, detail: 'Envio à produção não concluído: ' + message});
    await logSax('entrega', orderId, false, null, message);
    return {status: 'erro', message, os};
  }
}

/**
 * Mensagem para o admin: as regras do site e o FTP já falam português; erro de banco ou desconhecido
 * vira uma mensagem genérica (nunca expõe SQL nem detalhes internos).
 */
function deliveryMessage(error: unknown): string {
  if (error instanceof FtpDeliveryError) return error.message;
  const raw = error as {code?: unknown; sqlMessage?: unknown; name?: unknown; message?: unknown};
  if (error instanceof Error && raw.name === 'Error' && raw.code === undefined && raw.sqlMessage === undefined && typeof raw.message === 'string' && raw.message) return raw.message;
  return errorInfo(error).message;
}

/** id_item de cada código de produto da OS. */
async function osItems(os: number): Promise<Map<number, number>> {
  const result = await getDatabase().query('SELECT codigo,id_item FROM zangraf_sax_os_produtos WHERE os=$1 AND id_item IS NOT NULL', [os]);
  return new Map(result.rows.map(row => [Number(row.codigo), Number(row.id_item)]));
}

/** Lê a cópia temporária e confere: JPG de verdade, mesmas medidas em pixels e mesmo tamanho recebido do cliente. */
async function readTemporary(file: FileRow): Promise<{bytes: Buffer; sha256: string}> {
  const object = await getObject(file.pathname).catch(() => null);
  if (!object) throw new SyncError(`A cópia temporária de ${file.filename} não foi encontrada.`, 409);
  const bytes = Buffer.from(await new Response(object.stream).arrayBuffer());
  if (Number(file.size_bytes) > 0 && bytes.length !== Number(file.size_bytes)) throw new SyncError(`${file.filename} mudou de tamanho desde o recebimento (${bytes.length} de ${file.size_bytes} bytes).`, 409);
  const meta = await sharp(bytes, {limitInputPixels: 100_000_000}).metadata().catch(() => null);
  if (!meta || meta.format !== 'jpeg') throw new SyncError(`${file.filename} não é um JPG válido.`, 409);
  if (meta.width !== Number(file.width_px) || meta.height !== Number(file.height_px)) throw new SyncError(`${file.filename} tem ${meta.width}×${meta.height} px; o esperado é ${file.width_px}×${file.height_px} px.`, 409);
  return {bytes, sha256: createHash('sha256').update(bytes).digest('hex')};
}

/** Parou no meio por tempo. Se algum arquivo chegou, não gasta tentativa: pedido grande continua até o fim. */
async function partial(orderId: string, os: number | null, sent: number, total: number, progressed: boolean): Promise<DeliveryResult> {
  const message = `Enviados ${sent} de ${total} arquivos. O envio continua na próxima tentativa.`;
  await getDatabase().query("UPDATE zangraf_orders SET delivery_status='parcial',delivery_attempts=GREATEST(delivery_attempts-$3,0),delivery_error=$2,delivery_lock_until=NULL,delivery_at=now(3) WHERE id=$1", [orderId, message, progressed ? 1 : 0]);
  return {status: 'parcial', message, os, enviados: sent, total};
}

async function finish(orderId: string, os: number | null, count: number, userId: string | null): Promise<DeliveryResult> {
  const db = getDatabase();
  await db.query("UPDATE zangraf_orders SET delivery_status='enviado',delivery_error=NULL,delivery_lock_until=NULL,delivery_at=now(3) WHERE id=$1", [orderId]);
  const message = count ? `OS ${os} gerada e ${count} JPG(s) entregues no FTP da produção.` : `OS ${os} gerada (pedido sem arquivos de impressão).`;
  await recordOrderEvent(db, {orderId, kind: 'entrega', status: 'enviado', source: userId ? 'admin' : 'sistema', userId, detail: message});
  const moved = await db.query("UPDATE zangraf_orders SET status='production',updated_at=now(3) WHERE id=$1 AND status='paid'", [orderId]);
  if (moved.rowCount) await recordOrderEvent(db, {orderId, kind: 'pedido', status: 'production', source: userId ? 'admin' : 'sistema', userId, detail: 'Enviado à produção'});
  await logSax('entrega', orderId, true, 200, message);
  return {status: 'enviado', message, os, enviados: count, total: count};
}

/**
 * Pedidos que precisam de (nova) tentativa: pagos e ainda sem entrega, com erro ou parcial.
 * Os autorizados pela administração sem pagamento entram só depois do primeiro envio feito por ela.
 * Parcial continua na rotina seguinte; erro espera 20 horas, para as 12 tentativas durarem dias.
 * Pedidos que a equipe já levou à produção antes desta função existir (status production sem
 * nenhuma tentativa) ficam de fora.
 */
export async function pendingDeliveries(limit = 5): Promise<string[]> {
  const result = await getDatabase().query(`SELECT id FROM zangraf_orders
    WHERE (delivery_lock_until IS NULL OR delivery_lock_until < now(3)) AND delivery_attempts < 12
      AND ((status='paid' AND delivery_status IS NULL)
        OR ((status IN ('paid','production') OR (status='awaiting_payment' AND production_authorized_at IS NOT NULL))
          AND (delivery_status IN ('parcial','enviando') OR (delivery_status='erro' AND delivery_at < now(3) - INTERVAL 20 HOUR))))
    ORDER BY delivery_at IS NULL DESC, delivery_at LIMIT $1`, [limit]);
  return result.rows.map(row => String(row.id));
}
