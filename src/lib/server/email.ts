import 'server-only';
import {getDatabase} from './db';

/**
 * Envio de e-mails transacionais pela API HTTP da Resend.
 * Só fica ativo com RESEND_API_KEY e EMAIL_FROM (ex.: "Zangraf <contato@zangraf.com.br>").
 */
export function emailConfigured() {
  return Boolean(process.env.RESEND_API_KEY?.trim() && process.env.EMAIL_FROM?.trim());
}

export async function sendEmail({to, subject, text, html, headers}: {to: string; subject: string; text: string; html: string; headers?: Record<string, string>}) {
  if (!emailConfigured()) throw new Error('Envio de e-mail não configurado');
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {Authorization: `Bearer ${process.env.RESEND_API_KEY!.trim()}`, 'Content-Type': 'application/json'},
    body: JSON.stringify({from: process.env.EMAIL_FROM!.trim(), to: [to], subject, text, html, ...(process.env.EMAIL_REPLY_TO?.trim() ? {reply_to: process.env.EMAIL_REPLY_TO.trim()} : {}), ...(headers ? {headers} : {})}),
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

export function reportReceivedEmail(protocol: string) {
  return {
    subject: `Denúncia recebida: ${protocol}`,
    text: `Recebemos sua denúncia. Protocolo: ${protocol}\n\nNossa equipe vai analisar as informações. O recebimento não remove o conteúdo automaticamente.`,
    html: `<p>Recebemos sua denúncia. Protocolo: <strong>${escapeHtml(protocol)}</strong></p><p>Nossa equipe vai analisar as informações. O recebimento não remove o conteúdo automaticamente.</p>`,
  };
}

/** Único caminho para e-mail de marketing: só envia a quem está inscrito e sempre inclui o cancelamento. */
export async function sendMarketingEmail(userId: string, {subject, text, html}: {subject: string; text: string; html: string}) {
  const found = await getDatabase().query('SELECT u.email,m.token FROM zangraf_marketing_list m JOIN `user` u ON u.id=m.user_id WHERE m.user_id=$1 AND m.subscribed', [userId]);
  if (!found.rowCount) return false;
  const base = new URL(process.env.BETTER_AUTH_URL!).origin, token = found.rows[0].token;
  const link = `${base}/cancelar-emails?token=${token}`;
  await sendEmail({to: found.rows[0].email, subject, text: `${text}\n\nNão quer mais receber? Cancele: ${link}`, html: `${html}<p><a href="${escapeHtml(link)}">Cancelar inscrição</a></p>`,
    headers: {'List-Unsubscribe': `<${base}/api/cancelar-emails?token=${token}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click'}});
  return true;
}
