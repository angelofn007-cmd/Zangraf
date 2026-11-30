import 'server-only';
import {AdminError, adminError, adminResponse, requireAdmin} from '../admin-access';
import {getDatabase} from '../db';
import {producao, ProducaoError, ProducaoNotConfigured} from './client';
import {errorInfo, logSax, SyncError} from './sync';
import {MapperError} from './mappers';

/** Resposta de erro das rotas de produção: mensagens em português; "não conectada" vira 503. */
export function producaoRouteError(error: unknown) {
  if (error instanceof AdminError) return adminError(error);
  if (error instanceof ProducaoNotConfigured) return adminResponse({message: error.message, notConnected: true}, 503);
  if (error instanceof ProducaoError || error instanceof SyncError || error instanceof MapperError) {
    const info = errorInfo(error);
    return adminResponse({message: info.message, ...(error instanceof MapperError && error.missing.length ? {missing: error.missing} : {})}, info.status);
  }
  return adminError(error);
}

export async function auditAdmin(userId: string, action: string, target: string) {
  await getDatabase().query('INSERT INTO zangraf_admin_audit(user_id,action,target_id) VALUES($1,$2,$3)', [userId, action, target.slice(0, 200)]).catch(() => undefined);
}

/** Aprovar ou finalizar um álbum da diagramação, com auditoria e log. */
export async function diagramacaoAction(request: Request, context: {params: Promise<{id: string}>}, action: 'aprovar' | 'finalizar') {
  let id = 0;
  try {
    const session = await requireAdmin(request);
    id = positiveInt((await context.params).id, 'Álbum');
    const result = action === 'aprovar' ? await producao.aprovarDiagramacao(id) : await producao.finalizarDiagramacao(id);
    await logSax('diagramacao.' + action, 'álbum ' + id, true, 200, null);
    await auditAdmin(session.user.id, 'sax-diagramacao-' + action, String(id));
    return adminResponse({result});
  } catch (error) {
    if (id && error instanceof ProducaoError) await logSax('diagramacao.' + action, 'álbum ' + id, false, error.status, error.message);
    return producaoRouteError(error);
  }
}

export function positiveInt(value: unknown, label: string): number {
  const n = Number(value);
  if (!Number.isInteger(n) || n <= 0 || n > 2_000_000_000) throw new AdminError(`${label} inválido.`, 400);
  return n;
}
