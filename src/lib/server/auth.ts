import 'server-only';
import {betterAuth} from 'better-auth';
import {nextCookies} from 'better-auth/next-js';
import {networkInterfaces} from 'node:os';
import {headers} from 'next/headers';
import {getDatabase, getMysqlPool, databaseConfigured} from './db';
import {emailConfigured, passwordResetEmail, sendEmail} from './email';
import {getSupportContacts} from './content';
import {clearLimit, limitKey} from './rate-limit';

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
    // Site local em desenvolvimento: aceita também os endereços deste computador na rede, para abrir no celular
    // (scripts/start-local.sh --celular). Nunca no site publicado (NODE_ENV=production) nem com endereço de verdade.
    const lan = process.env.NODE_ENV === 'production' ? [] : Object.values(networkInterfaces()).flat().filter(a => a && a.family === 'IPv4' && !a.internal).map(a => a!.address);
    return ['127.0.0.1', 'localhost', ...lan].map(host => `${url.protocol}//${host}${url.port ? ':' + url.port : ''}`);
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
      // "Esqueci minha senha" só funciona com e-mail configurado (SMTP_* ou RESEND_API_KEY, mais EMAIL_FROM).
      // O link vale 1 hora e uma única vez; trocar a senha encerra as sessões abertas em outros aparelhos.
      ...(emailConfigured() ? {
        revokeSessionsOnPasswordReset: true,
        resetPasswordTokenExpiresIn: 60 * 60,
        sendResetPassword: async ({user, url}: {user: {email: string; name: string}; url: string}) => {
          await sendEmail({to: user.email, ...passwordResetEmail(user.name, url, await getSupportContacts())});
        },
        onPasswordReset: async ({user}: {user: {id: string; email: string}}) => {
          // Quem abriu o link provou que o e-mail é seu: a conta passa a constar como confirmada,
          // e a pausa por senhas erradas (se houver) acaba, para a pessoa entrar na hora com a senha nova.
          await getDatabase().query('UPDATE `user` SET emailVerified=true WHERE id=$1', [user.id]).catch(error => console.error('Confirmação do e-mail após nova senha:', (error as Error).message));
          await clearLimit(limitKey('login', user.email));
        },
      } : {}),
    },
    socialProviders: googleAuthenticationConfigured() ? {google: {
      clientId: process.env.GOOGLE_CLIENT_ID!, clientSecret: process.env.GOOGLE_CLIENT_SECRET!,
      prompt: 'select_account',
    }} : {},
    // Limites por IP mais apertados nas rotas que um robô mais ataca (os demais seguem o padrão do better-auth).
    // O limite por conta, que não depende do IP, fica em src/app/api/auth/[...all]/route.ts.
    rateLimit: {enabled: true, storage: 'database', customRules: {
      '/sign-in/email': {window: 60, max: 5},
      '/sign-up/email': {window: 600, max: 5},
      '/request-password-reset': {window: 600, max: 3},
      '/reset-password': {window: 600, max: 5},
      '/change-password': {window: 600, max: 5},
    }},
    // Atrás do nginx (deploy/nginx.conf), que sobrescreve este cabeçalho com o IP real do visitante.
    advanced: {ipAddress: {ipAddressHeaders: ['x-real-ip', 'x-forwarded-for']}},
    databaseHooks: {account: {create: {after: async (account, context) => {
      // Proteção contra "sequestro prévio" de conta: alguém cria uma conta com senha usando o e-mail de outra pessoa
      // (sem confirmar o e-mail) e espera o dono entrar pelo Google, que junta as contas. Quando o Google prova que o
      // e-mail é do dono e a conta ainda não tinha e-mail confirmado, a senha antiga (de quem quer que a tenha criado)
      // e as sessões abertas com ela deixam de valer. O dono segue pelo Google ou cria uma senha nova em "Esqueci minha senha".
      if (account.providerId !== 'google' || !context) return;
      const internal = context.context.internalAdapter;
      const user = await internal.findUserById(account.userId);
      if (!user || user.emailVerified) return;
      const passwords = (await internal.findAccounts(account.userId)).filter(a => a.providerId === 'credential');
      if (!passwords.length) return;
      for (const password of passwords) await internal.deleteAccount(password.id);
      await internal.deleteUserSessions(account.userId);
    }}}},
    plugins: [nextCookies()],
  });
}
export function googleAuthenticationConfigured() {
  return authenticationConfigured() && Boolean(process.env.GOOGLE_CLIENT_ID?.trim() && process.env.GOOGLE_CLIENT_SECRET?.trim());
}
/**
 * O Google devolve a pessoa sempre ao endereço oficial do site (BETTER_AUTH_URL). Se a página foi aberta por outro
 * endereço (ex.: o celular entrando pelo IP do computador na rede, com o site configurado como 127.0.0.1), a volta
 * cairia num endereço que aquele aparelho não abre ("O Safari não pode abrir a página"). Nesse caso o botão fica
 * desligado com um aviso. No site no domínio o endereço é o mesmo e nada muda.
 */
export async function googleReachableHere() {
  if (!googleAuthenticationConfigured()) return false;
  try {
    const base = new URL(process.env.BETTER_AUTH_URL!);
    const host = (await headers()).get('host')?.toLowerCase();
    if (!host) return true;
    if (host === base.host.toLowerCase()) return true;
    const loopback = ['127.0.0.1', 'localhost'];
    const requested = new URL('http://' + host);
    return loopback.includes(base.hostname) && loopback.includes(requested.hostname) && requested.port === base.port;
  } catch { return true; }
}
let instance: ReturnType<typeof createAuth> | undefined;
export function getAuth() { return instance ??= createAuth(); }
export async function getSession() { return authenticationConfigured() ? getAuth().api.getSession({headers: await headers()}) : null; }
export async function isAdmin(userId: string) {
  const result = await getDatabase().query('SELECT user_id FROM zangraf_admins WHERE user_id=$1', [userId]);
  return result.rowCount === 1;
}
