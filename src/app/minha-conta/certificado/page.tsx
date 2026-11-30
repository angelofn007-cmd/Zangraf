import {connection} from 'next/server';
import {redirect} from 'next/navigation';
import {authenticationConfigured, getSession} from '@/lib/server/auth';
import {getProfile, type CustomerProfile} from '@/lib/server/customer-profile';
import {certifiedDestination} from '@/lib/login-destination';
import {CustomerProfileForm} from '@/components/customer-profile-form';

export const metadata = {title: 'Cadastro completo', robots: {index: false, follow: false}};

export default async function Page({searchParams}: {searchParams: Promise<{destino?: string}>}) {
  await connection();
  const {destino} = await searchParams;
  const destination = certifiedDestination(destino);
  const enabled = authenticationConfigured();
  const session = enabled ? await getSession().catch(() => null) : null;
  if (enabled && !session) redirect('/entrar?destino=' + encodeURIComponent(destination === '/pagamento' ? '/minha-conta/certificado?destino=/pagamento' : '/minha-conta/certificado'));
  let profile: CustomerProfile | null = null;
  let loadError = false;
  if (session) { try { profile = await getProfile(session.user.id); } catch { loadError = true; } }
  return <CustomerProfileForm
    enabled={enabled && !loadError}
    loadError={loadError}
    destination={destination}
    account={{name: session?.user.name ?? '', email: session?.user.email ?? ''}}
    initial={profile ? {kind: profile.kind, document: profile.document, name: profile.name, email: profile.email, phone: profile.phone, cep: profile.cep, street: profile.street, number: profile.number, complement: profile.complement, district: profile.district, city: profile.city, state: profile.state} : null}
    certified={Boolean(profile?.certifiedAt)}
  />;
}
