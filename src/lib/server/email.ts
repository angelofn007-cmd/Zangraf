import 'server-only';

/**
 * Envio de e-mails transacionais pela API HTTP da Resend.
 * Só fica ativo com RESEND_API_KEY e EMAIL_FROM (ex.: "Zangraf <contato@zangraf.com.br>").
 */
export function emailConfigured() {
  return Boolean(process.env.RESEND_API_KEY?.trim() && process.env.EMAIL_FROM?.trim());
}

export async function sendEmail({to, subject, text, html}: {to: string; subject: string; text: string; html: string}) {
  if (!emailConfigured()) throw new Error('Envio de e-mail não configurado');
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {Authorization: `Bearer ${process.env.RESEND_API_KEY!.trim()}`, 'Content-Type': 'application/json'},
    body: JSON.stringify({from: process.env.EMAIL_FROM!.trim(), to: [to], subject, text, html}),
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error(`Falha ao enviar e-mail (${response.status})`);
}

const escapeHtml = (value: string) => value.replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'})[c]!);

export function passwordResetEmail(name: string, url: string) {
  const first = name.trim().split(/\s+/)[0] || '';
  const greeting = first ? `Olá, ${first}!` : 'Olá!';
  return {
    subject: 'Crie uma nova senha na Zangraf',
    text: `${greeting}\n\nRecebemos um pedido para criar uma nova senha na sua conta Zangraf. Abra o link abaixo (válido por 1 hora):\n\n${url}\n\nSe não foi você, ignore este e-mail. Sua senha continua a mesma.`,
    html: `<p>${escapeHtml(greeting)}</p><p>Recebemos um pedido para criar uma nova senha na sua conta Zangraf.</p><p><a href="${escapeHtml(url)}">Criar nova senha</a> (o link vale por 1 hora)</p><p>Se não foi você, ignore este e-mail. Sua senha continua a mesma.</p>`,
  };
}
