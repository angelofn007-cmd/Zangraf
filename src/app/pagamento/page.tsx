import {connection} from 'next/server';
import {redirect} from 'next/navigation';
import Link from 'next/link';
import {ArrowLeft, ArrowRight, BadgeCheck, CheckCircle2} from 'lucide-react';
import {Checkout, type CheckoutPrefill} from '@/components/checkout';
import '@/components/checkout-fields.css';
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
 // Frete e pagamento pedem o cadastro completo ("login com certificado").
 const profile = session ? await getProfile(session.user.id).catch(() => null) : null;
 const certified = !enabled || Boolean(profile?.certifiedAt);
 const prefill: CheckoutPrefill | undefined = profile?.certifiedAt && profile.kind === 'F'
  ? {name: profile.name, phone: profile.phone, cep: profile.cep, address: profile.street, number: profile.number, complement: profile.complement, district: profile.district, city: profile.city, state: profile.state}
  : profile?.certifiedAt ? {name: session?.user.name ?? '', phone: profile.phone, cep: '', address: '', number: '', complement: '', district: '', city: '', state: ''} : undefined;
 const cielo = getCieloConfig();
 const online = cielo ? {card: Boolean(cielo.sop), debit: Boolean(cielo.threeDs)} : null;
 return <section className="zg-section zg-cart-page zg-pay-page">
  <header className="zg-cart-head">
   <h1>Finalizar <em>pedido.</em></h1>
   <p>{certified ? 'Informe a entrega, escolha como pagar e pronto.' : 'Antes do frete e do pagamento, complete seu cadastro.'}</p>
  </header>
  {certified ? <Checkout enabled={enabled} prefill={prefill} online={online}/> : <div className="zg-pay-card zg-pay-gate">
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
