import Link from 'next/link';
import {notFound} from 'next/navigation';
import {ArrowLeft} from 'lucide-react';
import {authenticationConfigured, getSession} from '@/lib/server/auth';
import {getDatabase} from '@/lib/server/db';
import {getCieloConfig} from '@/lib/server/cielo';
import {CieloPayment, type PayMethod} from '@/components/cielo-payment';
import '@/components/cielo-payment.css';

export const metadata = {title: 'Pagar pedido', robots: {index: false, follow: false}};
type Props = {params: Promise<{id: string}>; searchParams: Promise<{forma?: string}>};
const money = new Intl.NumberFormat('pt-BR', {style: 'currency', currency: 'BRL'});

export default async function Page({params, searchParams}: Props) {
  const [{id}, {forma}] = await Promise.all([params, searchParams]);
  if (!/^[0-9a-f-]{36}$/i.test(id) || !authenticationConfigured()) notFound();
  const session = await getSession();
  if (!session) notFound();
  const order = (await getDatabase().query('SELECT id,status,total_cents FROM zangraf_orders WHERE id=$1 AND user_id=$2', [id, session.user.id])).rows[0];
  if (!order) notFound();
  const cfg = getCieloConfig();
  const shortId = String(order.id).slice(0, 8).toUpperCase();
  const back = <Link className="cz-back" href="/minha-conta/pedidos"><ArrowLeft size={15} aria-hidden="true"/>Meus pedidos</Link>;
  const method: PayMethod = !cfg?.sop ? 'pix' : forma === 'credito' ? 'credit' : forma === 'debito' && cfg.threeDs ? 'debit' : 'pix';
  if (order.status === 'awaiting_payment' && order.total_cents === null) return <div className="cz">{back}<div className="cz-card cz-note">
    <h2>Pedido #{shortId}</h2><p>O frete deste pedido ainda vai ser confirmado pela equipe. Assim que o valor final estiver pronto, você paga por aqui.</p>
  </div></div>;
  if (!cfg) return <div className="cz">{back}<div className="cz-card cz-note">
    <h2>Pedido #{shortId}</h2><p>O pagamento pelo site ainda não está disponível. A equipe envia as instruções de pagamento pelo WhatsApp.</p>
  </div></div>;
  return <div className="cz">
    {back}
    <CieloPayment orderId={String(order.id)} shortId={shortId} totalLabel={order.total_cents === null ? '' : money.format(Number(order.total_cents) / 100)} initialMethod={method}/>
  </div>;
}
