import {adminResponse, requireAdmin} from '@/lib/server/admin-access';
import {producao} from '@/lib/server/producao/client';
import {producaoRouteError} from '@/lib/server/producao/admin-route';
import type {TipoProduto} from '@/lib/server/producao/types';

const TIPOS: TipoProduto[] = ['foto', 'encadernacao', 'estojo', 'outros'];
/** Lista produtos do SAX com dimensões (mm e px a 300 dpi). */
export async function GET(request: Request) {
  try {
    await requireAdmin();
    const params = new URL(request.url).searchParams;
    const tipo = TIPOS.find(t => t === params.get('tipo'));
    const busca = (params.get('busca') || '').trim().slice(0, 80) || undefined;
    const ativos = params.get('ativos') === '0' ? 0 : 1;
    const produtos = await producao.listarProdutos({tipo, busca, ativos});
    const list = Array.isArray(produtos) ? produtos : [];
    return adminResponse({produtos: list.slice(0, 300), total: list.length});
  } catch (error) { return producaoRouteError(error); }
}
