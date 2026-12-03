import {connection} from 'next/server';
import {redirect} from 'next/navigation';
import {AcceptTerms} from '@/components/accept-terms';
import {authenticationConfigured, getSession} from '@/lib/server/auth';
import {hasAcceptedTerms} from '@/lib/server/consents';
import '@/components/legal.css';
export const metadata = {title: 'Aceitar termos', robots: {index: false, follow: false}};
export default async function Page({searchParams}: {searchParams: Promise<{destino?: string}>}) {
  await connection();
  const {destino} = await searchParams;
  const destination = typeof destino === 'string' && /^\/(minha-conta(\/[a-z]+)?|pagamento|diagramador(\?[\w=&%.-]*)?)$/.test(destino) ? destino : '/minha-conta';
  if (!authenticationConfigured()) redirect('/');
  const session = await getSession();
  if (!session) redirect('/entrar');
  if (await hasAcceptedTerms(session.user.id)) redirect(destination);
  return <section className="section zg-legal"><h1>Antes de continuar</h1><AcceptTerms destination={destination}/></section>;
}
