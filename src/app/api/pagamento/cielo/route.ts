import {jsonPrivate, requestError, requireCustomer} from '@/lib/server/customer-access';
import {paymentState} from '@/lib/server/payments';

// Consulta à Cielo das tentativas em aberto e, se pagou, envio à produção depois da resposta.
export const maxDuration = 300;

/** Situação do pagamento do pedido (a página do Pix pergunta a cada poucos segundos). */
export async function GET(request: Request) {
  try {
    const session = await requireCustomer(request);
    const orderId = new URL(request.url).searchParams.get('pedido') ?? '';
    return jsonPrivate(await paymentState(session.user.id, orderId));
  } catch (error) { return requestError(error); }
}
