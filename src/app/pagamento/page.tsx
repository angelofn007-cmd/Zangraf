import {connection} from 'next/server';
import {redirect} from 'next/navigation';
import {Checkout, type CheckoutProfile} from '@/components/checkout';
import '@/components/checkout-fields.css';
import '@/app/minha-conta/customer.css';
import '@/components/cielo-payment.css';
import {authenticationConfigured, getSession} from '@/lib/server/auth';
import {hasAcceptedTerms} from '@/lib/server/consents';
import {getProfile} from '@/lib/server/customer-profile';
import {getCieloConfig} from '@/lib/server/cielo';
export const metadata = {title: 'Finalizar pedido', robots: {index: false, follow: false}};
export default async function Page() {
 await connection();
 const enabled = authenticationConfigured();
 // Para finalizar é preciso entrar na conta; depois do login a pessoa volta direto para cá.
 const session = enabled ? await getSession().catch(() => null) : null;
 if (enabled && !session) redirect('/entrar?destino=pagamento');
 if (session && !await hasAcceptedTerms(session.user.id)) redirect('/aceitar-termos?destino=/pagamento');
 // Etapa Cadastro: o cadastro completo ("login com certificado") é preenchido aqui mesmo, dentro do pedido.
 let loadError = false;
 const saved = session ? await getProfile(session.user.id).catch(() => { loadError = true; return null; }) : null;
 const profile: CheckoutProfile | null = session ? {
  account: {name: session.user.name ?? '', email: session.user.email ?? ''}, loadError, certified: Boolean(saved?.certifiedAt),
  initial: saved ? {kind: saved.kind, document: saved.document, name: saved.name, email: saved.email, phone: saved.phone, cep: saved.cep, street: saved.street, number: saved.number, complement: saved.complement, district: saved.district, city: saved.city, state: saved.state} : null,
 } : null;
 const cielo = getCieloConfig();
 const online = cielo ? {card: Boolean(cielo.sop), debit: Boolean(cielo.threeDs)} : null;
 return <section className="zg-section zg-cart-page zg-pay-page">
  <header className="zg-cart-head">
   <h1>Finalizar <em>pedido.</em></h1>
   <p>Seus dados, a entrega e o pagamento, nesta ordem.</p>
  </header>
  <Checkout enabled={enabled} profile={profile} online={online}/>
 </section>;
}
