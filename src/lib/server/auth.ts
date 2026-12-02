import 'server-only';
import {betterAuth} from 'better-auth';
import {nextCookies} from 'better-auth/next-js';
import {headers} from 'next/headers';
import {getDatabase, getMysqlPool, databaseConfigured} from './db';
import {emailConfigured, passwordResetEmail, sendEmail} from './email';

export function authenticationConfigured() {
  if (!databaseConfigured() || !process.env.BETTER_AUTH_SECRET || process.env.BETTER_AUTH_SECRET.length < 32 || !process.env.BETTER_AUTH_URL) return false;
  try { return ['http:', 'https:'].includes(new URL(process.env.BETTER_AUTH_URL).protocol); } catch { return false; }
}
/**
 * No site local, 127.0.0.1 e localhost são o mesmo computador: aceita os dois endereços,
 * senão o login aberto pelo outro nome é recusado ("Invalid origin"). No site no ar não muda nada.
 */
export function loopbackAliases(baseURL: string): string[] {
  try {
    const url = new URL(baseURL);
    if (!['127.0.0.1', 'localhost'].includes(url.hostname)) return [];
    return ['127.0.0.1', 'localhost'].map(host => `${url.protocol}//${host}${url.port ? ':' + url.port : ''}`);
  } catch { return []; }
}
/** A origem do pedido é o próprio site? (no site local, 127.0.0.1 e localhost valem igual) */
export function trustedOrigin(origin: string | null): boolean {
  const base = process.env.BETTER_AUTH_URL;
  if (!origin || !base) return false;
  try { return origin === new URL(base).origin || loopbackAliases(base).includes(origin); } catch { return false; }
}
function createAuth() {
  if (!authenticationConfigured()) throw new Error('Autenticação não configurada');
  return betterAuth({
    appName: 'Zangraf', database: getMysqlPool(), secret: process.env.BETTER_AUTH_SECRET, baseURL: process.env.BETTER_AUTH_URL,
    trustedOrigins: loopbackAliases(process.env.BETTER_AUTH_URL!),
    // Um e-mail = uma conta: entrar pelo Google com o mesmo e-mail de uma conta criada com senha junta as duas
    // (decisão da Zangraf). O Google confirma que o e-mail é da pessoa, e a conta passa a constar como confirmada.
    account: {accountLinking: {enabled: true, trustedProviders: ['google'], requireLocalEmailVerified: false}},
    emailAndPassword: {
      enabled: true, minPasswordLength: 12, maxPasswordLength: 128,
      // "Esqueci minha senha" só funciona com e-mail configurado (RESEND_API_KEY + EMAIL_FROM).
      ...(emailConfigured() ? {
        revokeSessionsOnPasswordReset: true,
        sendResetPassword: async ({user, url}: {user: {email: string; name: string}; url: string}) => {
          await sendEmail({to: user.email, ...passwordResetEmail(user.name, url)});
        },
      } : {}),
    },
    socialProviders: googleAuthenticationConfigured() ? {google: {
      clientId: process.env.GOOGLE_CLIENT_ID!, clientSecret: process.env.GOOGLE_CLIENT_SECRET!,
      prompt: 'select_account',
    }} : {},
    rateLimit: {enabled: true, storage: 'database'},
    plugins: [nextCookies()],
  });
}
export function googleAuthenticationConfigured() {
  return authenticationConfigured() && Boolean(process.env.GOOGLE_CLIENT_ID?.trim() && process.env.GOOGLE_CLIENT_SECRET?.trim());
}
let instance: ReturnType<typeof createAuth> | undefined;
export function getAuth() { return instance ??= createAuth(); }
export async function getSession() { return authenticationConfigured() ? getAuth().api.getSession({headers: await headers()}) : null; }
export async function isAdmin(userId: string) {
  const result = await getDatabase().query('SELECT user_id FROM zangraf_admins WHERE user_id=$1', [userId]);
  return result.rowCount === 1;
}
