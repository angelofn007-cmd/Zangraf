import {publicApprovalImage} from '@/lib/server/approvals';
import {databaseConfigured} from '@/lib/server/db';

export const runtime = 'nodejs';

/** Cliente final: imagem de prévia de uma lâmina. */
export async function GET(request: Request, context: {params: Promise<{token: string; n: string}>}) {
  const {token, n} = await context.params;
  const found = databaseConfigured() && /^\d{1,3}$/.test(n) ? await publicApprovalImage(token, Number(n)).catch(() => null) : null;
  if (!found) return new Response('Prévia indisponível.', {status: 404, headers: {'Cache-Control': 'no-store'}});
  // O endereço leva ?v=<versão>; as prévias de uma versão publicada nunca mudam, então podem ficar no cache.
  const version = new URL(request.url).searchParams.get('v');
  const cache = version === String(found.version) ? 'private, max-age=31536000, immutable' : 'private, max-age=300';
  return new Response(found.stream, {headers: {'Content-Type': 'image/jpeg', 'Cache-Control': cache, 'X-Content-Type-Options': 'nosniff', 'X-Robots-Tag': 'noindex'}});
}
