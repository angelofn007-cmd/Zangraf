import {deleteObjects, getObject, getObjectStart} from '@/lib/server/storage';
import sharp from 'sharp';
import {MAX_FILE_BYTES} from '@/lib/file-limits';
import {verifyQueue} from '@/lib/server/image-queue';
import {getDatabase} from '@/lib/server/db';
import {requireCustomer, RequestError, requestError, jsonPrivate, readBody} from '@/lib/server/customer-access';

export const runtime = 'nodejs';
const HEADER_BYTES = 256 * 1024;

/** Lê o conteúdo até `limit` bytes; passou disso, recusa. */
async function readAll(stream: ReadableStream<Uint8Array>, limit: number) {
  const reader = stream.getReader(); const chunks: Uint8Array[] = []; let length = 0;
  try {
    while (true) {
      const part = await reader.read();
      if (part.done) break;
      length += part.value.length;
      if (length > limit) throw new Error('grande demais');
      chunks.push(part.value);
    }
  } finally { await reader.cancel().catch(() => undefined); }
  return Buffer.concat(chunks);
}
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
    // O cabeçalho do JPG (medidas e resolução) fica no começo: basta ler 256 KB em vez do arquivo inteiro.
    // O tamanho vem do R2, e o link de envio já exigia o tamanho e o tipo autorizados.
    const object = await getObjectStart(file.pathname, HEADER_BYTES);
    if (!object) throw new RequestError('O JPG ainda não chegou. Tente retomar o envio.', 409);
    const size = object.size;
    if (!Number.isFinite(size) || size < 1 || size > Number(file.max_bytes) || size > MAX_FILE_BYTES || object.contentType !== 'image/jpeg') {
      await object.stream.cancel();
      await reject('O arquivo não corresponde ao JPG autorizado. Envie de novo.');
    }
    let metadata;
    try { metadata = await sharp(await readAll(object.stream, HEADER_BYTES), {limitInputPixels: 100_000_000}).metadata(); }
    catch {
      // Cabeçalho maior que o trecho lido (raro): confere o arquivo inteiro.
      const whole = size > HEADER_BYTES ? await getObject(file.pathname) : null;
      try { metadata = whole ? await sharp(await readAll(whole.stream, Number(file.max_bytes)), {limitInputPixels: 100_000_000}).metadata() : undefined; }
      catch { metadata = undefined; }
      if (!metadata) return await reject('Não foi possível ler este JPG. Exporte o álbum novamente.');
    }
    if (metadata.format !== 'jpeg' || metadata.width !== file.width_px || metadata.height !== file.height_px || metadata.density !== file.dpi || (metadata.orientation && metadata.orientation !== 1)) await reject('As medidas ou a resolução do JPG não correspondem ao modelo contratado. Reabra o diagramador e confira o formato.');
    const updated = await getDatabase().query("UPDATE zangraf_order_files f JOIN zangraf_orders o ON o.id=f.order_id SET f.verified=true,f.uploaded=true,f.size_bytes=$1 WHERE f.id=$2 AND o.user_id=$3 AND o.status='draft'", [size, file.id, session.user.id]);
    if (!updated.rowCount) throw new RequestError('O pedido foi alterado durante o envio. Consulte seus pedidos.', 409);
    return jsonPrivate({verified: true});
  } catch (error) { return requestError(error); }
}
