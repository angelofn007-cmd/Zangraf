import {adminResponse, requireAdmin} from '@/lib/server/admin-access';
import {producao} from '@/lib/server/producao/client';
import {positiveInt, producaoRouteError} from '@/lib/server/producao/admin-route';

/** Detalhe de um produto do SAX (fotos trazem as encadernações e estojos que combinam). */
export async function GET(_request: Request, context: {params: Promise<{codigo: string}>}) {
  try {
    await requireAdmin();
    const {codigo} = await context.params;
    return adminResponse({produto: await producao.produto(positiveInt(codigo, 'Código do produto'))});
  } catch (error) { return producaoRouteError(error); }
}
