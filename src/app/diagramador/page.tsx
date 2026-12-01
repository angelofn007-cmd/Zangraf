import {redirect} from 'next/navigation';
import {DiagrammerLoader as Diagrammer} from '@/components/diagrammer-loader';
import {StudioStart} from '@/components/studio-start';
import {StudioOpening} from '@/components/studio-opening';
import {authenticationConfigured, getSession} from '@/lib/server/auth';
export const metadata={title:'Estúdio de álbuns'};
export default async function Page({searchParams}:{searchParams:Promise<{projeto?:string;item?:string}>}){
 const params=await searchParams;
 const query=new URLSearchParams();
 for(const key of ['item','projeto'] as const)if(typeof params[key]==='string'&&/^[a-f0-9-]{36}$/i.test(params[key]!))query.set(key,params[key]!);
 if(!query.size)return <StudioStart/>;
 // Para criar ou editar um álbum é preciso entrar na conta: o álbum fica ligado a ela. Vai direto ao login e volta para cá.
 const session=authenticationConfigured()?await getSession().catch(()=>null):null;
 if(authenticationConfigured()&&!session)redirect('/entrar?destino='+encodeURIComponent('/diagramador?'+query.toString()));
 return <section className="diagrammer-page" aria-label="Estúdio Zangraf"><StudioOpening name={session?.user.name}/><Diagrammer projectId={query.get('projeto')||undefined} cartItemId={query.get('item')||undefined}/></section>;
}
