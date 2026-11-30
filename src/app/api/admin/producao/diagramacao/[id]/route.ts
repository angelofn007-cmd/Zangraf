import {adminResponse, requireAdmin} from '@/lib/server/admin-access';
import {producao} from '@/lib/server/producao/client';
import {positiveInt, producaoRouteError} from '@/lib/server/producao/admin-route';

/** Situação de um álbum na diagramação do servidor. */
export async function GET(_request: Request, context: {params: Promise<{id: string}>}) {
  try {
    await requireAdmin();
    const id = positiveInt((await context.params).id, 'Álbum');
    return adminResponse({diagramacao: await producao.diagramacao(id)});
  } catch (error) { return producaoRouteError(error); }
}
