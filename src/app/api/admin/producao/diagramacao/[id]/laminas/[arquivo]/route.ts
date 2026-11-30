import {AdminError, requireAdmin} from '@/lib/server/admin-access';
import {producao, ProducaoError} from '@/lib/server/producao/client';
import {producaoErrorMessage} from '@/lib/server/producao/config';
import {positiveInt, producaoRouteError} from '@/lib/server/producao/admin-route';

/** Prévia reduzida e com marca d'água de uma lâmina (CAPA.jpg, LAMINA01.jpg…), repassada como imagem. */
export async function GET(request: Request, context: {params: Promise<{id: string; arquivo: string}>}) {
  try {
    await requireAdmin();
    const {id: rawId, arquivo} = await context.params;
    const id = positiveInt(rawId, 'Álbum');
    if (!/^(CAPA|LAMINA\d{1,3})\.jpg$/i.test(arquivo)) throw new AdminError('Arquivo de prévia inválido.', 400);
    const lado = Math.min(1600, Math.max(200, Number.parseInt(new URL(request.url).searchParams.get('lado') || '800', 10) || 800));
    const response = await producao.previaLamina(id, arquivo, lado);
    if (!response.ok) {
      let body: unknown = null;
      try { body = await response.json(); } catch { /* sem corpo JSON */ }
      throw new ProducaoError(producaoErrorMessage(response.status, body), response.status);
    }
    const type = response.headers.get('content-type') || 'image/jpeg';
    if (!type.startsWith('image/')) throw new ProducaoError('A produção não devolveu uma imagem.', 502);
    return new Response(response.body, {headers: {'Content-Type': type, 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff'}});
  } catch (error) { return producaoRouteError(error); }
}
