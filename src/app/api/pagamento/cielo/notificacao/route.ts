import {timingSafeEqual} from 'node:crypto';
import {getCieloConfig} from '@/lib/server/cielo';
import {handleNotification} from '@/lib/server/payments';

// Se o aviso confirma o pagamento, o pedido segue para a produção depois da resposta.
export const maxDuration = 300;

const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

/**
 * Aviso da Cielo (Notification Post), cadastrado no Site Cielo com o cabeçalho "X-Zangraf-Segredo".
 * O aviso só diz qual pagamento mudou: o site consulta a Cielo antes de fazer qualquer coisa.
 * Responde 200 sempre que o aviso foi entendido, para a Cielo não repetir.
 */
export async function POST(request: Request) {
  const cfg = getCieloConfig();
  if (!cfg) return new Response(null, {status: 503});
  if (cfg.notificationSecret && !same(request.headers.get('x-zangraf-segredo') ?? '', cfg.notificationSecret)) return new Response(null, {status: 401});
  let paymentId = '';
  try {
    const text = (await request.text()).slice(0, 4000);
    const body = text.trim().startsWith('{') ? JSON.parse(text) : Object.fromEntries(new URLSearchParams(text));
    paymentId = typeof body.PaymentId === 'string' ? body.PaymentId : '';
  } catch { return new Response(null, {status: 400}); }
  if (!/^[0-9a-f-]{36}$/i.test(paymentId)) return new Response(null, {status: 400});
  try {
    await handleNotification(paymentId);
    return new Response(null, {status: 200});
  } catch (error) {
    console.error('Cielo: aviso não processado:', (error as Error).message);
    return new Response(null, {status: 500});
  }
}
