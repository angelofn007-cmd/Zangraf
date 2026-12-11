import {connection} from 'next/server';
import {redirect} from 'next/navigation';
import Link from 'next/link';
import {ArrowLeft, ArrowRight, BadgeCheck, CheckCircle2} from 'lucide-react';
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
 // Frete e pagamento pedem o cadastro completo ("login com certificado"), feito uma vez em Minha conta.
 const saved = session ? await getProfile(session.user.id).catch(() => null) : null;
 const certified = !enabled || Boolean(saved?.certifiedAt);
 const profile: CheckoutProfile | null = session ? {
  accountName: session.user.name ?? '',
  initial: saved?.certifiedAt ? {kind: saved.kind, document: saved.document, name: saved.name, email: saved.email, phone: saved.phone, cep: saved.cep, street: saved.street, number: saved.number, complement: saved.complement, district: saved.district, city: saved.city, state: saved.state} : null,
 } : null;
 const cielo = getCieloConfig();
 const online = cielo ? {card: Boolean(cielo.sop), debit: Boolean(cielo.threeDs)} : null;
 return <section className="zg-section zg-cart-page zg-pay-page">
  <header className="zg-cart-head">
   <h1>Finalizar <em>pedido.</em></h1>
   <p>{certified ? 'Informe a entrega, veja quando chega e pague.' : 'Antes do frete e do pagamento, complete seu cadastro.'}</p>
  </header>
  {certified ? <Checkout enabled={enabled} profile={profile} online={online}/> : <div className="zg-pay-card zg-pay-gate">
   <h2><BadgeCheck size={19} aria-hidden="true"/>Complete seu cadastro para calcular o frete e pagar</h2>
   <p>Sua conta já guarda seus álbuns. Para emitir o pedido, a produção precisa de alguns dados uma única vez:</p>
   <ul>
    <li><CheckCircle2 size={16} aria-hidden="true"/>Empresa: só o CNPJ, o resto buscamos na Receita.</li>
    <li><CheckCircle2 size={16} aria-hidden="true"/>Pessoa física: CPF, telefone e endereço.</li>
   </ul>
   <div className="zg-pay-actions">
    <Link className="back" href="/carrinho"><ArrowLeft size={15}/> Voltar ao carrinho</Link>
    <Link className="button zg-button" href="/minha-conta/certificado?destino=/pagamento">Completar cadastro <ArrowRight size={16}/></Link>
   </div>
  </div>}
 </section>;
}
