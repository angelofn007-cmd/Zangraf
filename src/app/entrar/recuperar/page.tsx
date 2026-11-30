import {connection} from 'next/server';
import {ForgotPassword} from '@/components/password-reset';
import {authenticationConfigured} from '@/lib/server/auth';
import {emailConfigured} from '@/lib/server/email';
import {getSiteContent} from '@/lib/server/content';
export const metadata = {title: 'Recuperar senha', robots: {index: false, follow: false}};
export default async function Page() {
  await connection();
  const content = await getSiteContent().catch(() => null);
  return <section className="section"><ForgotPassword emailEnabled={authenticationConfigured() && emailConfigured()} whatsapp={content?.whatsapp ?? ''}/></section>;
}
