import {connection} from 'next/server';
import {redirect} from 'next/navigation';
import {loginDestination} from '@/lib/login-destination';
import {Login} from '@/components/login';
import {authenticationConfigured,getSession,googleAuthenticationConfigured,googleReachableHere} from '@/lib/server/auth';
export const metadata={title:'Criar conta'};
export default async function Page({searchParams}:{searchParams:Promise<{destino?:string;erro?:string;error?:string}>}){
  await connection();
  const {destino,erro,error}=await searchParams;
  const destination=loginDestination(destino);
  // Quem já está conectado segue direto para onde ia.
  if(authenticationConfigured()&&await getSession().catch(()=>null))redirect(destination);
  return <section className="section"><Login register enabled={authenticationConfigured()} googleEnabled={await googleReachableHere()} googleElsewhere={googleAuthenticationConfigured()&&!await googleReachableHere()} googleError={erro==='google'?(error==='account_not_linked'?'account_not_linked':'google'):null} destination={destination}/></section>;
}
