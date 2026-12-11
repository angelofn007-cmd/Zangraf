import {createHash, createHmac} from 'node:crypto';

// Armazenamento de arquivos no Cloudflare R2 (API compatível com S3, assinatura AWS v4). Só no servidor.

const REGION = 'auto';
const UNSIGNED = 'UNSIGNED-PAYLOAD';
const sha256 = data => createHash('sha256').update(data).digest('hex');
const hmac = (key, data) => createHmac('sha256', key).update(data).digest();
const encode = value => encodeURIComponent(value).replace(/[!'()*]/g, char => '%' + char.charCodeAt(0).toString(16).toUpperCase());

/** Lê a configuração; null quando falta algo. Aceita o ID da conta sozinho ou o endereço completo do R2. */
export function r2Config(env = process.env) {
  const account = (env.R2_ACCOUNT_ID ?? '').trim().replace(/^https:\/\//, '').split(/[./]/)[0];
  const accessKeyId = (env.R2_ACCESS_KEY_ID ?? '').trim();
  const secretAccessKey = (env.R2_SECRET_ACCESS_KEY ?? '').trim();
  const bucket = (env.R2_BUCKET ?? '').trim();
  if (!/^[a-f0-9]{32}$/.test(account) || !accessKeyId || !secretAccessKey || !/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(bucket)) return null;
  return {host: account + '.r2.cloudflarestorage.com', accessKeyId, secretAccessKey, bucket};
}

function required() {
  const config = r2Config();
  if (!config) throw new Error('O armazenamento de arquivos (R2) não está configurado.');
  return config;
}

/** Assinatura AWS v4. `headers` em minúsculas; devolve o escopo e a assinatura. */
export function sign({config, method, path, query = '', headers, payload, date}) {
  const day = date.slice(0, 8);
  const names = Object.keys(headers).sort();
  const canonical = [method, path, query, ...names.map(name => name + ':' + String(headers[name]).trim()), '', names.join(';'), payload].join('\n');
  const region = config.region ?? REGION;
  const scope = `${day}/${region}/s3/aws4_request`;
  const key = ['s3', 'aws4_request'].reduce(hmac, hmac(hmac('AWS4' + config.secretAccessKey, day), region));
  const signature = createHmac('sha256', key).update(['AWS4-HMAC-SHA256', date, scope, sha256(canonical)].join('\n')).digest('hex');
  return {scope, signedHeaders: names.join(';'), signature};
}

const timestamp = (now = new Date()) => now.toISOString().replace(/[-:]|\.\d{3}/g, '');
const objectPath = (config, pathname) => '/' + [config.bucket, ...pathname.split('/')].map(encode).join('/');

async function call(method, pathname, {body, headers = {}, timeoutMs = 60_000} = {}) {
  const config = required();
  const date = timestamp();
  const path = objectPath(config, pathname);
  const payload = body ? sha256(body) : sha256('');
  const all = {...headers, host: config.host, 'x-amz-content-sha256': payload, 'x-amz-date': date};
  const {scope, signedHeaders, signature} = sign({config, method, path, headers: all, payload, date});
  const {host, ...sent} = all;
  return fetch('https://' + host + path, {
    method, body, cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(timeoutMs),
    headers: {...sent, authorization: `AWS4-HMAC-SHA256 Credential=${config.accessKeyId}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`},
  });
}

async function fail(action, response) {
  const code = /<Code>([^<]+)<\/Code>/.exec(await response.text().catch(() => ''))?.[1];
  throw new Error(`Falha ao ${action} no armazenamento (${response.status}${code ? ' ' + code : ''}).`);
}

/** Grava um arquivo; recusa se o caminho já existir. */
export async function putObject(pathname, bytes, contentType) {
  const response = await call('PUT', pathname, {body: bytes, headers: {'content-type': contentType, 'if-none-match': '*'}});
  if (!response.ok) await fail('gravar', response);
  await response.body?.cancel();
}

/** Lê um arquivo; null quando não existe. */
export async function getObject(pathname) {
  const response = await call('GET', pathname, {headers: {'accept-encoding': 'identity'}});
  if (response.status === 404) { await response.body?.cancel(); return null; }
  if (!response.ok || !response.body) await fail('ler', response);
  return {stream: response.body, size: Number(response.headers.get('content-length')), contentType: response.headers.get('content-type') ?? ''};
}

/**
 * Lê só o começo de um arquivo (o cabeçalho do JPG traz medidas e resolução); null quando não existe.
 * `size` é o tamanho do arquivo inteiro, informado pelo R2.
 */
export async function getObjectStart(pathname, bytes) {
  const response = await call('GET', pathname, {headers: {'accept-encoding': 'identity', range: `bytes=0-${bytes - 1}`}});
  if (response.status === 404) { await response.body?.cancel(); return null; }
  if (!response.ok || !response.body) await fail('ler', response);
  const total = /\/(\d+)$/.exec(response.headers.get('content-range') ?? '')?.[1];
  return {stream: response.body, size: Number(total ?? response.headers.get('content-length')), contentType: response.headers.get('content-type') ?? ''};
}

/** Apaga um ou vários arquivos. Caminho que não existe não é erro. */
export async function deleteObjects(pathnames) {
  const list = [].concat(pathnames);
  for (let start = 0; start < list.length; start += 10) {
    await Promise.all(list.slice(start, start + 10).map(async pathname => {
      const response = await call('DELETE', pathname);
      if (!response.ok && response.status !== 404) await fail('apagar', response);
      await response.body?.cancel();
    }));
  }
}

/**
 * Link temporário para o navegador enviar um arquivo direto ao R2. O tamanho e o tipo fazem parte da
 * assinatura: outro arquivo é recusado, e um caminho já usado não é sobrescrito.
 */
export function presignUpload(pathname, {contentType, size, expiresSeconds, now = new Date()}) {
  const config = required();
  const date = timestamp(now);
  const path = objectPath(config, pathname);
  const headers = {'content-length': String(size), 'content-type': contentType, host: config.host, 'if-none-match': '*'};
  const parameters = {
    'X-Amz-Algorithm': 'AWS4-HMAC-SHA256',
    'X-Amz-Content-Sha256': UNSIGNED,
    'X-Amz-Credential': `${config.accessKeyId}/${date.slice(0, 8)}/${REGION}/s3/aws4_request`,
    'X-Amz-Date': date,
    'X-Amz-Expires': String(expiresSeconds),
    'X-Amz-SignedHeaders': Object.keys(headers).sort().join(';'),
  };
  const query = Object.keys(parameters).sort().map(name => encode(name) + '=' + encode(parameters[name])).join('&');
  const {signature} = sign({config, method: 'PUT', path, query, headers, payload: UNSIGNED, date});
  return {url: `https://${config.host}${path}?${query}&X-Amz-Signature=${signature}`, headers: {'Content-Type': contentType, 'If-None-Match': '*'}};
}
