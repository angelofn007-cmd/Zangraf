import {requireCustomer, RequestError, requestError, jsonPrivate, readBody} from '@/lib/server/customer-access';
import {recordConsent} from '@/lib/server/consents';

export async function PUT(request: Request) {
  try {
    const session = await requireCustomer(request);
    const {kind, granted} = await readBody(request);
    if ((kind !== 'marketing' && kind !== 'ai') || typeof granted !== 'boolean') throw new RequestError('Escolha inválida.', 400);
    await recordConsent(session.user.id, kind, granted, 'minha conta');
    return jsonPrivate({saved: true});
  } catch (error) { return requestError(error); }
}
