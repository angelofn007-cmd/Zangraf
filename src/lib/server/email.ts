import 'server-only';
import nodemailer, {type Transporter} from 'nodemailer';
import {getDatabase} from './db';
import {formatWhatsapp, whatsappLink, type SupportContacts} from '@/lib/support';

/**
 * Envio de e-mails transacionais. Dois caminhos, use um:
 * - SMTP da hospedagem (a caixa de e-mail do próprio domínio): SMTP_HOST, SMTP_USER, SMTP_PASSWORD (+ SMTP_PORT, padrão 465);
 * - API HTTP da Resend: RESEND_API_KEY.
 * Os dois precisam de EMAIL_FROM (ex.: "Zangraf <avisos@zangraf.com.br>"). Com SMTP configurado, ele tem preferência.
 */
function smtpConfigured() {
  return Boolean(process.env.SMTP_HOST?.trim() && process.env.SMTP_USER?.trim() && process.env.SMTP_PASSWORD && process.env.EMAIL_FROM?.trim());
}
export function emailConfigured() {
  return smtpConfigured() || Boolean(process.env.RESEND_API_KEY?.trim() && process.env.EMAIL_FROM?.trim());
}

let smtp: Transporter | undefined;
function smtpTransport() {
  const port = Number(process.env.SMTP_PORT || 465);
  // 465 = conexão criptografada desde o início; 587 = começa simples e é obrigada a passar para TLS. Nunca envia sem criptografia.
  return smtp ??= nodemailer.createTransport({
    host: process.env.SMTP_HOST!.trim(), port, secure: port === 465, requireTLS: port !== 465,
    auth: {user: process.env.SMTP_USER!.trim(), pass: process.env.SMTP_PASSWORD!},
    connectionTimeout: 10_000, greetingTimeout: 10_000, socketTimeout: 20_000,
  });
}

export async function sendEmail({to, subject, text, html, headers}: {to: string; subject: string; text: string; html: string; headers?: Record<string, string>}) {
  if (!emailConfigured()) throw new Error('Envio de e-mail não configurado');
  const from = process.env.EMAIL_FROM!.trim(), replyTo = process.env.EMAIL_REPLY_TO?.trim() || undefined;
  if (smtpConfigured()) {
    await smtpTransport().sendMail({from, to, subject, text, html, replyTo, headers});
    return;
  }
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {Authorization: `Bearer ${process.env.RESEND_API_KEY!.trim()}`, 'Content-Type': 'application/json'},
    body: JSON.stringify({from, to: [to], subject, text, html, ...(replyTo ? {reply_to: replyTo} : {}), ...(headers ? {headers} : {})}),
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error(`Falha ao enviar e-mail (${response.status})`);
}

const escapeHtml = (value: string) => value.replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'})[c]!);
const siteOrigin = () => { try { return new URL(process.env.BETTER_AUTH_URL!).origin; } catch { return ''; } };

/** Bloco "Precisa de ajuda?" com os canais da Zangraf, em HTML e em texto. */
function supportBlock(support: SupportContacts | undefined) {
  const items: {label: string; href: string; text: string}[] = [];
  if (support?.whatsapp) items.push({label: 'WhatsApp', href: whatsappLink(support.whatsapp), text: formatWhatsapp(support.whatsapp)});
  if (support?.email) items.push({label: 'E-mail', href: `mailto:${support.email}`, text: support.email});
  if (support?.instagramUrl) items.push({label: 'Instagram', href: support.instagramUrl, text: support.instagramUrl.replace(/^https:\/\/(www\.)?/, '').replace(/\/$/, '')});
  if (!items.length) return {html: '', text: ''};
  return {
    text: `\n\nPrecisa de ajuda? Fale com a Zangraf:\n${items.map(i => `- ${i.label}: ${i.text}`).join('\n')}`,
    html: `<tr><td style="padding:26px 40px 0"><div style="border-top:1px solid #deded2;padding-top:22px">
      <p style="margin:0 0 8px;font:600 9px Arial,Helvetica,sans-serif;letter-spacing:.18em;text-transform:uppercase;color:#6d6e64">Precisa de ajuda?</p>
      <p style="margin:0 0 10px;font:14px/1.55 Arial,Helvetica,sans-serif;color:#252720">Se o link não funcionar ou você não tiver mais acesso a este e-mail, fale com a equipe Zangraf:</p>
      ${items.map(i => `<p style="margin:0 0 4px;font:14px/1.55 Arial,Helvetica,sans-serif;color:#252720"><strong style="font-weight:600">${i.label}:</strong> <a href="${escapeHtml(i.href)}" style="color:#252720;text-decoration:underline;text-decoration-color:#9d9d8e">${escapeHtml(i.text)}</a></p>`).join('')}
    </div></td></tr>`,
  };
}

/**
 * Modelo padrão dos e-mails da Zangraf: fundo bege, painel claro, título em serifa, um único botão amarelo.
 * Feito com tabelas e estilos na própria tag, que é o que Gmail, Outlook e celulares mostram igual.
 */
function brandedEmail({preheader, eyebrow, title, paragraphs, button, note, support}: {
  preheader: string; eyebrow: string; title: string; paragraphs: string[];
  button?: {label: string; url: string}; note?: string; support?: SupportContacts;
}) {
  const origin = siteOrigin(), help = supportBlock(support);
  const text = (p: string) => `<p style="margin:0 0 14px;font:15px/1.6 Arial,Helvetica,sans-serif;color:#252720">${p}</p>`;
  const html = `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${escapeHtml(title.replace(/<[^>]+>/g, ''))}</title></head>
<body style="margin:0;padding:0;background:#f5f0e6">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${escapeHtml(preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f5f0e6"><tr><td align="center" style="padding:36px 14px">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px">
    <tr><td style="padding:0 4px 22px">${origin ? `<img src="${origin}/brand/zangraf-660.png" width="122" height="66" alt="Zangraf" style="display:block;border:0;width:122px;height:66px;font:400 24px Georgia,'Times New Roman',serif;color:#252720">` : '<span style="font:22px Georgia,serif;color:#252720">Zangraf</span>'}</td></tr>
    <tr><td style="background:#fffdf7;border:1px solid #dcdccd;border-radius:8px">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
        <tr><td style="padding:38px 40px 0">
          <p style="margin:0 0 12px;font:600 9px Arial,Helvetica,sans-serif;letter-spacing:.18em;text-transform:uppercase;color:#6d6e64">${escapeHtml(eyebrow)}</p>
          <h1 style="margin:0 0 22px;font:400 32px/1.1 Georgia,'Times New Roman',serif;letter-spacing:-.03em;color:#252720">${title}</h1>
          ${paragraphs.map(text).join('')}
        </td></tr>
        ${button ? `<tr><td style="padding:8px 40px 6px">
          <table role="presentation" cellpadding="0" cellspacing="0"><tr><td style="background:#fdf153">
            <a href="${escapeHtml(button.url)}" style="display:inline-block;padding:17px 26px;font:500 13px Arial,Helvetica,sans-serif;color:#252720;text-decoration:none">${escapeHtml(button.label)} &rarr;</a>
          </td></tr></table>
          <p style="margin:16px 0 0;font:12px/1.55 Arial,Helvetica,sans-serif;color:#6d6e64">Se o botão não abrir, copie e cole este endereço no navegador:<br><a href="${escapeHtml(button.url)}" style="color:#6d6e64;word-break:break-all">${escapeHtml(button.url)}</a></p>
        </td></tr>` : ''}
        ${note ? `<tr><td style="padding:22px 40px 0"><p style="margin:0;padding:14px 16px;background:#f6f6ed;border:1px solid #deded2;font:13px/1.55 Arial,Helvetica,sans-serif;color:#414635">${note}</p></td></tr>` : ''}
        ${help.html}
        <tr><td style="padding:0 40px 36px"></td></tr>
      </table>
    </td></tr>
    <tr><td style="padding:22px 4px 0;font:11px/1.6 Arial,Helvetica,sans-serif;color:#6d6e64">Zangraf · álbuns, kits layflat e estojos.<br>Este é um e-mail automático sobre a sua conta${origin ? ` em <a href="${origin}" style="color:#6d6e64">${escapeHtml(origin.replace(/^https?:\/\//, ''))}</a>` : ''}. Não é preciso responder.</td></tr>
  </table>
</td></tr></table></body></html>`;
  return {html, supportText: help.text};
}

export function passwordResetEmail(name: string, url: string, support?: SupportContacts) {
  const first = name.trim().split(/\s+/)[0] || '';
  const greeting = first ? `Olá, ${first}.` : 'Olá.';
  const {html, supportText} = brandedEmail({
    preheader: 'Use o link para criar uma nova senha. Ele vale por 1 hora.',
    eyebrow: 'Sua conta Zangraf',
    title: 'Crie uma <em style="font-style:italic;color:#777b65">nova senha.</em>',
    paragraphs: [escapeHtml(greeting), 'Recebemos um pedido para criar uma nova senha na sua conta Zangraf. Toque no botão abaixo e escolha a senha nova, com pelo menos 12 caracteres.', 'O link vale por <strong style="font-weight:600">1 hora</strong> e só pode ser usado uma vez. Depois da troca, as sessões abertas em outros aparelhos são encerradas.'],
    button: {label: 'Criar nova senha', url},
    note: '<strong style="font-weight:600">Não foi você?</strong> Ignore este e-mail. Sua senha continua a mesma e ninguém entra na sua conta só com este aviso. A Zangraf nunca pede sua senha por e-mail, WhatsApp ou telefone.',
    support,
  });
  return {
    subject: 'Crie uma nova senha na Zangraf',
    text: `${greeting}\n\nRecebemos um pedido para criar uma nova senha na sua conta Zangraf. Abra o link abaixo (vale por 1 hora e só pode ser usado uma vez):\n\n${url}\n\nNão foi você? Ignore este e-mail. Sua senha continua a mesma. A Zangraf nunca pede sua senha por e-mail, WhatsApp ou telefone.${supportText}`,
    html,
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
