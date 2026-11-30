import {diagramacaoAction} from '@/lib/server/producao/admin-route';

/** Aprova um álbum em AGUARDANDO_APROVACAO (a produção responde 409 em outra situação). */
export async function POST(request: Request, context: {params: Promise<{id: string}>}) {
  return diagramacaoAction(request, context, 'aprovar');
}
