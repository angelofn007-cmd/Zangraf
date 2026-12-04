import {after} from 'next/server';
import {RequestError, requestError, jsonPrivate, readBody} from '@/lib/server/customer-access';
import {clientAction, notifyDecision, publicApproval} from '@/lib/server/approvals';
import {databaseConfigured} from '@/lib/server/db';
import {trustedOrigin} from '@/lib/server/auth';

export const runtime = 'nodejs';

const validToken = (token: string) => /^[A-Za-z0-9_-]{20,64}$/.test(token);

/** Cliente final: estado atual do álbum (a página consulta enquanto uma versão nova está chegando). */
export async function GET(_request: Request, context: {params: Promise<{token: string}>}) {
  try {
    const {token} = await context.params;
    const approval = databaseConfigured() && validToken(token) ? await publicApproval(token) : null;
    if (!approval) throw new RequestError('Este link não está mais disponível.', 404);
    return jsonPrivate({approval});
  } catch (error) { return requestError(error); }
}

/** Cliente final (sem conta): anota, desfaz, envia os ajustes ou aprova. Quem tem o link pode agir. */
export async function POST(request: Request, context: {params: Promise<{token: string}>}) {
  try {
    if (!databaseConfigured() || !process.env.BETTER_AUTH_URL) throw new RequestError('A aprovação online está indisponível no momento.', 503);
    if (!trustedOrigin(request.headers.get('origin'))) throw new RequestError('Origem não autorizada.', 403);
    const {token} = await context.params;
    if (!validToken(token)) throw new RequestError('Este link não está mais disponível.', 404);
    const {approval, decision} = await clientAction(token, await readBody(request));
    // O aviso ao fotógrafo sai depois da resposta: o cliente não espera o e-mail, e uma falha nele não desfaz a decisão.
    if (decision) after(() => notifyDecision(decision).catch(error => console.error('Aviso de aprovação não enviado:', error)));
    return jsonPrivate({approval});
  } catch (error) { return requestError(error); }
}
