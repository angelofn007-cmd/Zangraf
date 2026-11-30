import {adminResponse, requireAdmin} from '@/lib/server/admin-access';
import {producao} from '@/lib/server/producao/client';
import {positiveInt, producaoRouteError} from '@/lib/server/producao/admin-route';

/** Álbuns de um item (id_item) na diagramação. */
export async function GET(_request: Request, context: {params: Promise<{item: string}>}) {
  try {
    await requireAdmin();
    const item = positiveInt((await context.params).item, 'Item');
    const albuns = await producao.diagramacoesDoItem(item);
    return adminResponse({albuns: Array.isArray(albuns) ? albuns : []});
  } catch (error) { return producaoRouteError(error); }
}
