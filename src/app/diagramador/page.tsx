import {DiagrammerLoader as Diagrammer} from '@/components/diagrammer-loader';
import {StudioStart} from '@/components/studio-start';
import {StudioLoginGate} from '@/components/studio-login-gate';
import {authenticationConfigured, getSession} from '@/lib/server/auth';
export const metadata={title:'Estúdio de álbuns'};
export default async function Page({searchParams}:{searchParams:Promise<{projeto?:string;item?:string}>}){
 const params=await searchParams;
 const query=new URLSearchParams();
 for(const key of ['item','projeto'] as const)if(typeof params[key]==='string'&&/^[a-f0-9-]{36}$/i.test(params[key]!))query.set(key,params[key]!);
 if(!query.size)return <StudioStart/>;
 // Para criar ou editar um álbum é preciso a conta primária (só e-mail e senha): o álbum fica ligado à conta.
 const session=authenticationConfigured()?await getSession().catch(()=>null):null;
 const requireLoginToSave=authenticationConfigured()&&!session;
 if(requireLoginToSave)return <StudioLoginGate destination={'/diagramador?'+query.toString()}/>;
 return <section className="diagrammer-page" aria-label="Estúdio Zangraf"><Diagrammer projectId={query.get('projeto')||undefined} cartItemId={query.get('item')||undefined} requireLoginToSave={requireLoginToSave}/></section>;
}
