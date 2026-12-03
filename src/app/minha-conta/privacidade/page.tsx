import {PrivacySettings} from '@/components/privacy-settings';
import {authenticationConfigured, getSession} from '@/lib/server/auth';
import {currentConsents} from '@/lib/server/consents';
import '@/components/legal.css';
export const metadata = {title: 'Privacidade da conta'};
export default async function Page() {
  const session = authenticationConfigured() ? await getSession() : null;
  if (!session) return <p>Entre na sua conta para ver esta página.</p>;
  const {marketing, ai} = await currentConsents(session.user.id);
  return <PrivacySettings marketing={marketing} ai={ai}/>;
}
