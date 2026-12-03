import {toNextJsHandler} from 'better-auth/next-js';
import {getAuth,authenticationConfigured} from '@/lib/server/auth';
import {recordConsent} from '@/lib/server/consents';
import {TERMS_VERSION} from '@/lib/legal';
async function handle(request:Request){
  if(!authenticationConfigured())return Response.json({message:'O acesso às contas ainda está sendo preparado.'},{status:503});
  try {
    const signUp=request.method==='POST'&&new URL(request.url).pathname.replace(/\/+$/,'').endsWith('/sign-up/email');
    if(signUp&&request.headers.get('x-zangraf-termos')!==TERMS_VERSION)return Response.json({message:'Aceite os termos para criar a conta.'},{status:400});
    const handlers=toNextJsHandler(getAuth());
    const response=await (request.method==='GET'?handlers.GET(request):handlers.POST(request));
    if(signUp&&response.ok){
      // Se o registro falhar, a tela de aceite pede de novo na entrada da conta.
      try{
        const userId=(await response.clone().json())?.user?.id;
        if(typeof userId==='string'){
          await recordConsent(userId,'terms',true,'cadastro');
          if(request.headers.get('x-zangraf-marketing')==='1')await recordConsent(userId,'marketing',true,'cadastro');
        }
      }catch(error){console.error('Registro de aceite:',(error as Error).message);}
    }
    return response;
  } catch {return Response.json({message:'Não foi possível acessar as contas. Tente novamente em instantes.'},{status:503})}
}
export const GET=handle;export const POST=handle;
