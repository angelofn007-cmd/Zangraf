import {jsonPrivate, readBody, requestError, requireCustomer} from '@/lib/server/customer-access';
import {payWithPix} from '@/lib/server/payments';

export const maxDuration = 300;

/** Gera o QR Code do Pix (ou devolve o que ainda vale) para o saldo do pedido. */
export async function POST(request: Request) {
  try {
    const session = await requireCustomer(request);
    const body = await readBody(request);
    return jsonPrivate(await payWithPix(session.user.id, String(body.orderId ?? '')));
  } catch (error) { return requestError(error); }
}
