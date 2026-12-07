import Link from 'next/link';
import { ArrowRight, BadgeCheck, Mail, ShieldCheck, UserRound } from 'lucide-react';
import { headers } from 'next/headers';
import { authenticationConfigured, getAuth, getSession, googleAuthenticationConfigured, googleReachableHere } from '@/lib/server/auth';
import { GoogleLinkButton, SignOut } from '@/components/login';
import { isCertified } from '@/lib/server/customer-profile';

export const metadata = { title: 'Meus dados' };
export default async function Page({ searchParams }: { searchParams: Promise<{ google?: string; error?: string }> }) {
  const session = authenticationConfigured() ? await getSession() : null;
  if (!session) return <div className="ca-empty">
    <span className="ca-avatar is-empty" aria-hidden="true"><UserRound size={34} strokeWidth={1.5} /></span>
    <h2>Nenhuma conta conectada</h2>
    <p>Entre para ver seus dados.</p>
    <Link className="ca-button" href="/entrar">Entrar</Link>
  </div>;
  const certified = await isCertified(session.user.id).catch(() => false);
  const { google, error } = await searchParams;
  // Pela própria autenticação (funciona com qualquer banco): a conta já tem o Google ligado?
  const googleLinked = googleAuthenticationConfigured() && await getAuth().api.listUserAccounts({ headers: await headers() })
    .then(accounts => accounts.some(account => account.providerId === 'google')).catch(() => false);
  const googleMessage = google === 'conectado' && googleLinked ? 'Conta Google conectada. Agora você pode entrar pelo botão do Google.'
    : google === 'erro' ? (error === 'email_doesn\'t_match' || error?.includes('email') ? 'A conta Google escolhida tem outro e-mail. Use a conta Google com o mesmo e-mail desta conta.' : 'Não foi possível conectar a conta Google. Tente novamente.') : '';
  const initials = session.user.name.trim().split(/\s+/).slice(0, 2).map(part => part[0]).join('').toUpperCase() || '?';
  return <div className="ca-profile">
    <span className="ca-avatar" aria-hidden="true">{initials}</span>
    <div className="ca-profile-main">
      <h2>{session.user.name}</h2>
      <p><Mail size={15} aria-hidden="true" />{session.user.email}</p>
    </div>
    <div className="ca-profile-actions">
      <Link href="/privacidade" className="ca-link"><ShieldCheck size={16} aria-hidden="true" />Privacidade</Link>
      <span className="ca-signout"><SignOut /></span>
    </div>
    {googleAuthenticationConfigured() && <div className="ca-profile-cert ca-google">
      <span className={'cp-status' + (googleLinked ? ' is-done' : '')}>{googleLinked ? <><BadgeCheck size={16} aria-hidden="true" />Login com Google conectado</> : <><UserRound size={16} aria-hidden="true" />Login com Google</>}</span>
      <p>{googleLinked ? 'Você pode entrar com o Google ou com e-mail e senha.' : 'Conecte sua conta Google para entrar com um clique. Use a conta Google com o mesmo e-mail desta conta.'}</p>
      {!googleLinked && (await googleReachableHere() ? <GoogleLinkButton /> : <p className="ca-google-error">Para conectar o Google, abra o site pelo endereço oficial.</p>)}
      {googleMessage && <p role="status" className={google === 'erro' ? 'ca-google-error' : 'ca-google-ok'}>{googleMessage}</p>}
    </div>}
    <div className="ca-profile-cert">
      <span className={'cp-status' + (certified ? ' is-done' : '')}>{certified ? <><BadgeCheck size={16} aria-hidden="true" />Cadastro completo (certificado)</> : <><UserRound size={16} aria-hidden="true" />Cadastro básico</>}</span>
      <p>{certified ? 'Seus dados de entrega e pagamento estão prontos.' : 'Sua conta salva seus álbuns. Para o frete e o pagamento, complete o cadastro.'}</p>
      <Link className="ca-link" href="/minha-conta/certificado">{certified ? 'Ver ou editar cadastro' : 'Completar cadastro'}<ArrowRight size={15} aria-hidden="true" /></Link>
    </div>
  </div>;
}
