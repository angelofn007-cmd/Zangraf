import {presignUpload} from '@/lib/server/storage';
import {getDatabase} from '@/lib/server/db';
import {MAX_FILE_BYTES, MAX_FILE_MB, UPLOAD_LINK_SECONDS, USER_BUDGET_BYTES, storeBudgetBytes} from '@/lib/file-limits';
import {requireCustomer, RequestError, requestError, jsonPrivate, readBody} from '@/lib/server/customer-access';

export const runtime = 'nodejs';
/**
 * Espaço em uso: arquivos de pedidos ainda abertos (rascunho, aguardando pagamento, pago ou em produção)
 * dos últimos 60 dias. Arquivos conferidos contam pelo tamanho real; os não conferidos só contam
 * enquanto o envio pode acontecer (já chegou ou a reserva ainda vale).
 */
const USED_SQL = `SELECT COALESCE(sum(CASE WHEN f.verified THEN f.size_bytes ELSE f.max_bytes END),0) AS bytes
  FROM zangraf_order_files f JOIN zangraf_orders o ON o.id=f.order_id
  WHERE o.status IN ('draft','awaiting_payment','paid','production') AND o.created_at > now() - INTERVAL 60 DAY AND f.blob_deleted_at IS NULL
  AND (f.verified OR f.uploaded OR f.token_expires_at > now()) AND f.id <> $1`;

/** Autoriza o envio de um JPG do pedido: reserva o espaço e devolve um link temporário do armazenamento. */
export async function POST(request: Request) {
  try {
    const session = await requireCustomer(request);
    const {fileId, size} = await readBody(request);
    if (typeof fileId !== 'string' || typeof size !== 'number' || !Number.isInteger(size) || size < 1 || size > MAX_FILE_BYTES) throw new RequestError(`Cada JPG pode ter até ${MAX_FILE_MB} MB.`, 400);
    const client = await getDatabase().connect();
    try {
      await client.query('BEGIN');
      // Trava por cliente: o envio de um não segura a fila dos outros. O teto geral é só uma proteção de gasto,
      // então pequenas diferenças entre envios simultâneos não importam.
      const lock = await client.query("SELECT GET_LOCK(CONCAT('zangraf-files:',$1),10) AS ok", [session.user.id]);
      if (Number(lock.rows[0].ok) !== 1) throw new RequestError('O envio está ocupado. Tente novamente em instantes.', 503);
      const found = await client.query('SELECT f.*,o.status FROM zangraf_order_files f JOIN zangraf_orders o ON o.id=f.order_id WHERE f.id=$1 AND o.user_id=$2 FOR UPDATE OF f,o', [fileId, session.user.id]);
      const file = found.rows[0];
      if (!file) throw new RequestError('Arquivo não autorizado.', 404);
      if (file.status !== 'draft' || file.verified) throw new RequestError('Este arquivo já foi enviado ou o pedido está fechado.', 409);
      const reservation = Math.max(Number(file.max_bytes), size);
      const used = await client.query(USED_SQL, [file.id]);
      if (Number(used.rows[0].bytes) + reservation > storeBudgetBytes(process.env)) throw new RequestError('O espaço para arquivos está cheio no momento. Entre em contato com a Zangraf; seu álbum continua salvo neste navegador.', 507);
      const mine = await client.query(USED_SQL + ' AND o.user_id=$2', [file.id, session.user.id]);
      if (Number(mine.rows[0].bytes) + reservation > USER_BUDGET_BYTES) throw new RequestError('Seus pedidos em aberto já ocupam o espaço máximo de arquivos. Finalize ou cancele um pedido, ou fale com a Zangraf; seu álbum continua salvo neste navegador.', 507);
      const link = presignUpload(file.pathname, {contentType: 'image/jpeg', size, expiresSeconds: UPLOAD_LINK_SECONDS});
      // O R2 não avisa quando o arquivo chega: o espaço conta como usado desde a autorização.
      await client.query('UPDATE zangraf_order_files SET max_bytes=$1,token_expires_at=$2,uploaded=true WHERE id=$3', [reservation, new Date(Date.now() + UPLOAD_LINK_SECONDS * 1000), file.id]);
      await client.query('COMMIT');
      return jsonPrivate(link);
    } catch (error) { await client.query('ROLLBACK'); throw error; }
    finally { client.release(); }
  } catch (error) { return requestError(error); }
}
