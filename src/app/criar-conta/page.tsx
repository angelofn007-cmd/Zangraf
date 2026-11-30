import {connection} from 'next/server';
import {redirect} from 'next/navigation';
import {loginDestination} from '@/lib/login-destination';
import {Login} from '@/components/login';
import {authenticationConfigured,getSession,googleAuthenticationConfigured} from '@/lib/server/auth';
export const metadata={title:'Criar conta'};
export default async function Page({searchParams}:{searchParams:Promise<{destino?:string;erro?:string}>}){
  await connection();
  const {destino,erro}=await searchParams;
  const destination=loginDestination(destino);
  // Quem já está conectado segue direto para onde ia.
  if(authenticationConfigured()&&await getSession().catch(()=>null))redirect(destination);
  return <section className="section"><Login register enabled={authenticationConfigured()} googleEnabled={googleAuthenticationConfigured()} googleError={erro==='google'} destination={destination}/></section>;
}
