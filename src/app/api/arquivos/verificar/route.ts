import {deleteObjects, getObject} from '@/lib/server/storage';
import sharp from 'sharp';
import {MAX_FILE_BYTES} from '@/lib/file-limits';
import {verifyQueue} from '@/lib/server/image-queue';
import {getDatabase} from '@/lib/server/db';
import {requireCustomer, RequestError, requestError, jsonPrivate, readBody} from '@/lib/server/customer-access';

export const runtime = 'nodejs';
export async function POST(request: Request) { return verifyQueue(() => verify(request)); }

async function verify(request: Request) {
  try {
    const session = await requireCustomer(request);
    const body = await readBody(request);
    if (typeof body.fileId !== 'string') throw new RequestError('Arquivo inválido.', 400);
    const found = await getDatabase().query('SELECT f.*,o.status FROM zangraf_order_files f JOIN zangraf_orders o ON o.id=f.order_id WHERE f.id=$1 AND o.user_id=$2', [body.fileId, session.user.id]);
    const file = found.rows[0];
    if (!file) throw new RequestError('Arquivo não encontrado.', 404);
    if (file.verified) return jsonPrivate({verified: true});
    if (file.status !== 'draft') throw new RequestError('O pedido já foi fechado.', 409);
    // JPG recusado: apaga o arquivo para o cliente poder enviar de novo (o envio não sobrescreve arquivos).
    const reject = async (message: string): Promise<never> => {
      await deleteObjects(file.pathname).catch(() => undefined);
      await getDatabase().query('UPDATE zangraf_order_files SET uploaded=false WHERE id=$1 AND verified=false', [file.id]).catch(() => undefined);
      throw new RequestError(message, 400);
    };
    const object = await getObject(file.pathname);
    if (!object) throw new RequestError('O JPG ainda não chegou. Tente retomar o envio.', 409);
    if (object.size > Number(file.max_bytes) || object.size > MAX_FILE_BYTES || object.contentType !== 'image/jpeg') {
      await object.stream.cancel();
      await reject('O arquivo não corresponde ao JPG autorizado. Envie de novo.');
    }
    const reader = object.stream.getReader();
    const chunks: Uint8Array[] = [];
    let length = 0;
    let tooLarge = false;
    try {
      while (true) {
        const part = await reader.read();
        if (part.done) break;
        length += part.value.length;
        if (length > Number(file.max_bytes) || length > MAX_FILE_BYTES) { tooLarge = true; break; }
        chunks.push(part.value);
      }
    } finally { await reader.cancel(); }
    if (tooLarge) await reject('O JPG ultrapassa o limite de tamanho.');
    let metadata;
    try { metadata = await sharp(Buffer.concat(chunks), {limitInputPixels: 100_000_000}).metadata(); }
    catch { return await reject('Não foi possível ler este JPG. Exporte o álbum novamente.'); }
    if (metadata.format !== 'jpeg' || metadata.width !== file.width_px || metadata.height !== file.height_px || metadata.density !== file.dpi || (metadata.orientation && metadata.orientation !== 1)) await reject('As medidas ou a resolução do JPG não correspondem ao modelo contratado. Reabra o diagramador e confira o formato.');
    const updated = await getDatabase().query("UPDATE zangraf_order_files f JOIN zangraf_orders o ON o.id=f.order_id SET f.verified=true,f.uploaded=true,f.size_bytes=$1 WHERE f.id=$2 AND o.user_id=$3 AND o.status='draft'", [length, file.id, session.user.id]);
    if (!updated.rowCount) throw new RequestError('O pedido foi alterado durante o envio. Consulte seus pedidos.', 409);
    return jsonPrivate({verified: true});
  } catch (error) { return requestError(error); }
}
