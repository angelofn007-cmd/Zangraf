// Copia todos os arquivos do Vercel Blob para o R2 e confere o conteúdo. Não apaga nada; pode rodar de novo.
// Uso: preencha BLOB_READ_WRITE_TOKEN e R2_* no .env.local e rode: node scripts/copiar-blob-para-r2.mjs
import {existsSync} from 'node:fs';
import {get, list} from '@vercel/blob';
import {getObject, putObject, r2Config} from '../src/lib/r2.mjs';

if (existsSync('.env.local')) process.loadEnvFile('.env.local');
if (!process.env.BLOB_READ_WRITE_TOKEN || !r2Config()) throw new Error('Preencha BLOB_READ_WRITE_TOKEN e as variáveis R2_* no .env.local.');
const buffer = async stream => Buffer.from(await new Response(stream).arrayBuffer());
let cursor, copied = 0, already = 0, failed = 0;
do {
  const page = await list({cursor, limit: 500});
  for (const {pathname} of page.blobs) {
    try {
      const source = await get(pathname, {access: 'private', useCache: false});
      if (!source || source.statusCode !== 200) throw new Error('não foi possível ler do Blob');
      const bytes = await buffer(source.stream);
      let target = await getObject(pathname);
      const existed = !!target;
      if (!target) { await putObject(pathname, bytes, source.blob.contentType); target = await getObject(pathname); }
      if (!target || !bytes.equals(await buffer(target.stream))) throw new Error('o conteúdo no R2 está diferente');
      if (existed) already++; else copied++;
    } catch (error) { failed++; console.error('FALHOU ' + pathname + ': ' + error.message); }
  }
  cursor = page.hasMore ? page.cursor : undefined;
} while (cursor);
console.log(`Copiados: ${copied}. Já estavam iguais: ${already}. Falhas: ${failed}.`);
if (failed) process.exitCode = 1;
