import {jsonPrivate, readBody, requestError, requireCustomer} from '@/lib/server/customer-access';
import {payWithCard} from '@/lib/server/payments';

// A venda pode levar até 40 s; sem resposta, a conferência roda depois, dentro deste tempo.
export const maxDuration = 300;

/** Cobra no cartão com o PaymentToken da Cielo (o número do cartão nunca passa por aqui). */
export async function POST(request: Request) {
  try {
    const session = await requireCustomer(request);
    return jsonPrivate(await payWithCard(session.user.id, await readBody(request)));
  } catch (error) { return requestError(error); }
}
