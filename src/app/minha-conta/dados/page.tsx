import Link from 'next/link';
import { ArrowRight, BadgeCheck, Mail, ShieldCheck, UserRound } from 'lucide-react';
import { authenticationConfigured, getSession } from '@/lib/server/auth';
import { SignOut } from '@/components/login';
import { isCertified } from '@/lib/server/customer-profile';

export const metadata = { title: 'Meus dados' };
export default async function Page() {
  const session = authenticationConfigured() ? await getSession() : null;
  if (!session) return <div className="ca-empty">
    <span className="ca-avatar is-empty" aria-hidden="true"><UserRound size={34} strokeWidth={1.5} /></span>
    <h2>Nenhuma conta conectada</h2>
    <p>Entre para ver seus dados.</p>
    <Link className="ca-button" href="/entrar">Entrar</Link>
  </div>;
  const certified = await isCertified(session.user.id).catch(() => false);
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
    <div className="ca-profile-cert">
      <span className={'cp-status' + (certified ? ' is-done' : '')}>{certified ? <><BadgeCheck size={16} aria-hidden="true" />Cadastro completo (certificado)</> : <><UserRound size={16} aria-hidden="true" />Cadastro básico</>}</span>
      <p>{certified ? 'Seus dados de entrega e pagamento estão prontos.' : 'Sua conta salva seus álbuns. Para o frete e o pagamento, complete o cadastro.'}</p>
      <Link className="ca-link" href="/minha-conta/certificado">{certified ? 'Ver ou editar cadastro' : 'Completar cadastro'}<ArrowRight size={15} aria-hidden="true" /></Link>
    </div>
  </div>;
}
