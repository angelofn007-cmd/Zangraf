import {connection} from 'next/server';
import {NewPassword} from '@/components/password-reset';
import {getSupportContacts} from '@/lib/server/content';
export const metadata = {title: 'Nova senha', robots: {index: false, follow: false}};
export default async function Page({searchParams}: {searchParams: Promise<{token?: string; error?: string}>}) {
  await connection();
  const {token, error} = await searchParams;
  const valid = typeof token === 'string' && /^[A-Za-z0-9_-]{8,200}$/.test(token);
  return <section className="section"><NewPassword token={valid ? token : ''} invalid={Boolean(error) || !valid} support={await getSupportContacts()}/></section>;
}
