import {AdminError, adminResponse, requireAdmin} from '@/lib/server/admin-access';
import {producao} from '@/lib/server/producao/client';
import {producaoRouteError} from '@/lib/server/producao/admin-route';

/** Busca clientes no SAX (nome, apelido, CPF/CNPJ ou código; até 50). */
export async function GET(request: Request) {
  try {
    await requireAdmin();
    const busca = (new URL(request.url).searchParams.get('busca') || '').trim().slice(0, 80);
    if (busca.length < 2) throw new AdminError('Digite pelo menos 2 caracteres para buscar no SAX.', 400);
    const clientes = await producao.buscarClientes(busca);
    return adminResponse({clientes: Array.isArray(clientes) ? clientes : []});
  } catch (error) { return producaoRouteError(error); }
}
