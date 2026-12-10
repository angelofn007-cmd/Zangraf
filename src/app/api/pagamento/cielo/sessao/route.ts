import {jsonPrivate, readBody, requestError, requireCustomer} from '@/lib/server/customer-access';
import {paymentSession} from '@/lib/server/payments';

export const maxDuration = 300;

/** Abre a página de pagamento: chaves de uso único do formulário de cartão e da autenticação do banco. */
export async function POST(request: Request) {
  try {
    const session = await requireCustomer(request);
    const body = await readBody(request);
    // IP de quem paga (a bandeira Visa pede na autenticação do débito). Vem do proxy do servidor (nginx).
    const ip = (request.headers.get('x-forwarded-for')?.split(',')[0] ?? request.headers.get('x-real-ip') ?? '').trim();
    return jsonPrivate(await paymentSession(session.user.id, String(body.orderId ?? ''), /^[0-9a-f:.]{3,45}$/i.test(ip) ? ip : null));
  } catch (error) { return requestError(error); }
}
