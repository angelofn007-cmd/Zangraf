import {after} from 'next/server';
import {autoSendCustomer} from '@/lib/server/producao/sync';
import {requireCustomer, requestError, jsonPrivate, readBody} from '@/lib/server/customer-access';
import {getProfile, saveProfile, ProfileValidationError} from '@/lib/server/customer-profile';

/** Cadastro completo do cliente logado ("login com certificado"). */
export async function GET(request: Request) {
  try {
    const session = await requireCustomer(request);
    const profile = await getProfile(session.user.id);
    return jsonPrivate({profile, account: {name: session.user.name, email: session.user.email}});
  } catch (error) { return requestError(error); }
}

export async function PUT(request: Request) {
  try {
    const session = await requireCustomer(request);
    const body = await readBody(request);
    const profile = await saveProfile(session.user.id, body);
    // Depois da resposta: o cliente não espera o SAX.
    if (profile.certifiedAt && !profile.saxClientId) after(() => autoSendCustomer(session.user.id));
    return jsonPrivate({profile});
  } catch (error) {
    if (error instanceof ProfileValidationError) return jsonPrivate({message: error.message, errors: error.errors}, 400);
    return requestError(error);
  }
}
