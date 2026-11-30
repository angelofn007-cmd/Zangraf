import {diagramacaoAction} from '@/lib/server/producao/admin-route';

/** Pede a finalização do item: o serviço finaliza quando todos os álbuns forem publicados. */
export async function POST(request: Request, context: {params: Promise<{id: string}>}) {
  return diagramacaoAction(request, context, 'finalizar');
}
