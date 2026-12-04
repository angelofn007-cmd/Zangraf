import {publicApprovalImage} from '@/lib/server/approvals';
import {databaseConfigured} from '@/lib/server/db';

export const runtime = 'nodejs';

/** Cliente final: imagem de prévia de uma lâmina. Com ?fotos=1,3, as fotos aparecem destacadas (e-mail do fotógrafo). */
export async function GET(request: Request, context: {params: Promise<{token: string; n: string}>}) {
  const {token, n} = await context.params;
  const params = new URL(request.url).searchParams;
  const photos = (params.get('fotos') || '').split(',').filter(v => /^(10|[1-9])$/.test(v)).map(Number).slice(0, 10);
  const found = databaseConfigured() && /^\d{1,3}$/.test(n) ? await publicApprovalImage(token, Number(n), photos).catch(error => { console.error('Prévia de aprovação indisponível:', error); return null; }) : null;
  if (!found) return new Response('Prévia indisponível.', {status: 404, headers: {'Cache-Control': 'no-store'}});
  // O endereço leva ?v=<versão>; as prévias de uma versão publicada nunca mudam, então podem ficar no cache.
  const cache = params.get('v') === String(found.version) ? 'private, max-age=31536000, immutable' : 'private, max-age=300';
  return new Response(found.stream, {headers: {'Content-Type': 'image/jpeg', 'Cache-Control': cache, 'X-Content-Type-Options': 'nosniff', 'X-Robots-Tag': 'noindex'}});
}
