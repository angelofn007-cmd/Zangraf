import {connection} from 'next/server';
import {ForgotPassword} from '@/components/password-reset';
import {authenticationConfigured} from '@/lib/server/auth';
import {emailConfigured} from '@/lib/server/email';
import {getSupportContacts} from '@/lib/server/content';
export const metadata = {title: 'Recuperar senha', robots: {index: false, follow: false}};
export default async function Page() {
  await connection();
  return <section className="section"><ForgotPassword emailEnabled={authenticationConfigured() && emailConfigured()} support={await getSupportContacts()}/></section>;
}
