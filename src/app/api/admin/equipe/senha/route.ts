import {headers} from 'next/headers';
import {getDatabase} from '@/lib/server/db';
import {getAuth} from '@/lib/server/auth';
import {emailConfigured} from '@/lib/server/email';
import {hitLimit, limitKey} from '@/lib/server/rate-limit';
import {AdminError, adminError, adminResponse, readAdminBody, requireAdmin} from '@/lib/server/admin-access';

/**
 * Atendimento: a equipe confirma quem é a pessoa (WhatsApp, e-mail) e manda o link de nova senha.
 * O link vai sempre para o e-mail da própria conta: ninguém da equipe vê, escolhe ou troca a senha de um cliente.
 */
export async function POST(request: Request) {
  try {
    const session = await requireAdmin(request);
    if (!emailConfigured()) throw new AdminError('O envio de e-mails ainda não está configurado (SMTP ou Resend). Até lá, oriente a pessoa a entrar pelo Google, se ela usa Gmail.', 503);
    const body = await readAdminBody(request);
    if (typeof body.userId !== 'string' || !body.userId || body.userId.length > 128) throw new AdminError('Conta inválida.', 400);
    const found = await getDatabase().query<{email: string}>('SELECT email FROM `user` WHERE id=$1', [body.userId]);
    const email = found.rows[0]?.email;
    if (!email) throw new AdminError('Conta não encontrada.', 404);
    if (await hitLimit(limitKey('reset-equipe', body.userId), 60 * 60) > 3) throw new AdminError('Já enviamos 3 links para esta conta na última hora. Peça para a pessoa conferir a caixa de spam.', 429);
    await getAuth().api.requestPasswordReset({body: {email, redirectTo: '/entrar/nova-senha'}, headers: await headers()});
    await getDatabase().query('INSERT INTO zangraf_admin_audit(user_id,action,target_id) VALUES($1,$2,$3)', [session.user.id, 'send-password-reset', body.userId]);
    return adminResponse({sent: true, email: maskEmail(email)});
  } catch (error) { return adminError(error); }
}

function maskEmail(email: string) {
  const [name, domain] = email.split('@');
  return `${name.slice(0, 2)}•••@${domain}`;
}
