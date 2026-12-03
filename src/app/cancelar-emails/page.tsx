import {Unsubscribe} from '@/components/unsubscribe';
import '@/components/legal.css';
export const metadata = {title: 'Cancelar e-mails', robots: {index: false, follow: false}, referrer: 'no-referrer' as const};
export default async function Page({searchParams}: {searchParams: Promise<{token?: string}>}) {
  const {token} = await searchParams;
  return <article className="section zg-legal"><h1>Cancelar e-mails</h1><Unsubscribe token={typeof token === 'string' ? token : ''}/></article>;
}
