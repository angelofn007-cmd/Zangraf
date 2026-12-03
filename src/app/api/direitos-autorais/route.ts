import {randomBytes, randomUUID} from 'node:crypto';
import {getDatabase} from '@/lib/server/db';
import {RequestError, requestError, jsonPrivate} from '@/lib/server/customer-access';
import {trustedOrigin} from '@/lib/server/auth';
import {deleteObjects, putObject, storageConfigured} from '@/lib/server/storage';
import {emailConfigured, reportReceivedEmail, sendEmail} from '@/lib/server/email';
import {MAX_FILES, MAX_FILE_BYTES, evidenceType, parseReport} from '@/lib/ip-reports';

export const runtime = 'nodejs';
const MAX_BODY = MAX_FILES * MAX_FILE_BYTES + 200_000;

/** Recebe uma denúncia. Nada é removido automaticamente: a equipe analisa. */
export async function POST(request: Request) {
  const stored: string[] = [];
  let saved = false;
  try {
    if (!trustedOrigin(request.headers.get('origin'))) throw new RequestError('Origem não autorizada.', 403);
    const length = Number(request.headers.get('content-length'));
    if (!length || length > MAX_BODY) throw new RequestError('Envie até 3 arquivos de 5 MB.', 413);
    const form = await request.formData().catch(() => { throw new RequestError('Formulário inválido.', 400); });
    if (form.get('site')) throw new RequestError('Formulário inválido.', 400); // campo escondido: só robôs preenchem
    let input; try { input = parseReport(key => form.get(key)); } catch (error) { throw new RequestError((error as Error).message, 400); }
    const uploads = form.getAll('files').filter((file): file is File => file instanceof File && file.size > 0);
    if (uploads.length > MAX_FILES || uploads.some(file => file.size > MAX_FILE_BYTES)) throw new RequestError('Envie até 3 arquivos de 5 MB.', 413);
    if (uploads.length && !storageConfigured()) throw new RequestError('O envio de arquivos está indisponível. Envie a denúncia sem anexos.', 503);
    const db = getDatabase();
    const recent = await db.query('SELECT COUNT(*) AS total,COALESCE(SUM(email=$1),0) AS mine FROM zangraf_ip_reports WHERE created_at>now(3)-INTERVAL 1 HOUR', [input.email]);
    if (Number(recent.rows[0].mine) >= 3 || Number(recent.rows[0].total) >= 30) throw new RequestError('Muitas denúncias em pouco tempo. Tente de novo em uma hora.', 429);
    const id = randomUUID();
    const protocol = `DA-${new Date().getUTCFullYear()}-${randomBytes(5).toString('hex').toUpperCase()}`;
    const files = [];
    for (const file of uploads) {
      const bytes = Buffer.from(await file.arrayBuffer());
      const type = evidenceType(bytes);
      if (!type) throw new RequestError('Anexe apenas JPG, PNG ou PDF.', 400);
      const fileId = randomUUID(), pathname = `denuncias/${id}/${fileId}`;
      await putObject(pathname, bytes, type); stored.push(pathname);
      files.push({fileId, name: file.name.replace(/[^\p{L}\p{N} ._-]/gu, '_').slice(0, 150) || 'arquivo', type, size: bytes.length, pathname});
    }
    const client = await db.connect();
    try {
      await client.query('BEGIN');
      await client.query('INSERT INTO zangraf_ip_reports(id,protocol,name,email,relation,work,location,details) VALUES($1,$2,$3,$4,$5,$6,$7,$8)', [id, protocol, input.name, input.email, input.relation, input.work, input.location, input.details]);
      for (const file of files) await client.query('INSERT INTO zangraf_ip_report_files(id,report_id,filename,content_type,size_bytes,pathname) VALUES($1,$2,$3,$4,$5,$6)', [file.fileId, id, file.name, file.type, file.size, file.pathname]);
      await client.query("INSERT INTO zangraf_ip_report_history(report_id,action,to_status) VALUES($1,'denúncia recebida','recebida')", [id]);
      await client.query('COMMIT'); saved = true;
    } catch (error) { await client.query('ROLLBACK'); throw error; } finally { client.release(); }
    let emailed = false;
    if (emailConfigured()) {
      emailed = await sendEmail({to: input.email, ...reportReceivedEmail(protocol)}).then(() => true, () => false);
      if (emailed) await db.query('UPDATE zangraf_ip_reports SET confirmation_sent=true WHERE id=$1', [id]).catch(() => undefined);
    }
    return jsonPrivate({protocol, emailed}, 201);
  } catch (error) {
    if (!saved && stored.length) await deleteObjects(stored).catch(() => undefined);
    return requestError(error instanceof RequestError ? error : new RequestError('Não foi possível enviar a denúncia. Tente novamente.', 503));
  }
}
