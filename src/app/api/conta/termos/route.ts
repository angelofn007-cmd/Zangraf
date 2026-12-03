import {requireCustomer, RequestError, requestError, jsonPrivate, readBody} from '@/lib/server/customer-access';
import {recordConsent} from '@/lib/server/consents';
import {TERMS_VERSION} from '@/lib/legal';

export async function POST(request: Request) {
  try {
    const session = await requireCustomer(request);
    const body = await readBody(request);
    if (body.accepted !== true || body.version !== TERMS_VERSION) throw new RequestError('Marque a caixa dos termos para continuar.', 400);
    await recordConsent(session.user.id, 'terms', true, 'tela de aceite');
    if (body.marketing === true) await recordConsent(session.user.id, 'marketing', true, 'tela de aceite');
    return jsonPrivate({saved: true});
  } catch (error) { return requestError(error); }
}
