import {unsubscribe} from '@/lib/server/consents';

/** Cancela os e-mails de marketing: pelo botão da página ou pelo cancelamento de um clique do próprio e-mail. */
export async function POST(request: Request) {
  try {
    const ok = await unsubscribe(new URL(request.url).searchParams.get('token') ?? '');
    return Response.json({message: ok ? 'Pronto. Você não receberá mais e-mails de novidades.' : 'Este link não é válido.'}, {status: ok ? 200 : 404, headers: {'Cache-Control': 'no-store'}});
  } catch { return Response.json({message: 'Não foi possível cancelar agora. Tente novamente.'}, {status: 503}); }
}
