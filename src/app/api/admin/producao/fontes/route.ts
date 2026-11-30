import {adminResponse, requireAdmin} from '@/lib/server/admin-access';
import {producao} from '@/lib/server/producao/client';
import {producaoRouteError} from '@/lib/server/producao/admin-route';

/** Fontes cadastradas no servidor da diagramação. */
export async function GET() {
  try {
    await requireAdmin();
    const fontes = await producao.listarFontes();
    return adminResponse({fontes: Array.isArray(fontes) ? fontes : []});
  } catch (error) { return producaoRouteError(error); }
}
