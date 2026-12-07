import {toNextJsHandler} from 'better-auth/next-js';
import {getAuth,authenticationConfigured} from '@/lib/server/auth';
import {recordConsent} from '@/lib/server/consents';
import {TERMS_VERSION} from '@/lib/legal';
import {clearLimit,hitLimit,limitKey,peekLimit} from '@/lib/server/rate-limit';
/** Senha errada para o mesmo e-mail: depois de 10 em 15 min, o login por senha dessa conta pausa 15 min, venha de qualquer IP. */
const LOGIN_FAILURES=10,LOGIN_WINDOW=15*60,RESET_EMAILS=3,RESET_WINDOW=60*60;
async function loginEmail(request:Request){
  try{const body=await request.clone().json();return typeof body?.email==='string'&&body.email.length<=254?body.email:null;}catch{return null;}
}
async function handle(request:Request){
  if(!authenticationConfigured())return Response.json({message:'O acesso às contas ainda está sendo preparado.'},{status:503});
  try {
    const path=new URL(request.url).pathname.replace(/\/+$/,'');
    const signUp=request.method==='POST'&&path.endsWith('/sign-up/email');
    if(signUp&&request.headers.get('x-zangraf-termos')!==TERMS_VERSION)return Response.json({message:'Aceite os termos para criar a conta.'},{status:400});
    // "Esqueci minha senha": no máximo 3 links por hora para o mesmo e-mail, venha de onde vier (ninguém enche a caixa de outra pessoa).
    // A resposta é igual à de sempre, para não revelar se o e-mail tem conta.
    if(request.method==='POST'&&path.endsWith('/request-password-reset')){
      const resetEmail=await loginEmail(request);
      if(resetEmail&&await hitLimit(limitKey('reset',resetEmail),RESET_WINDOW)>RESET_EMAILS)return Response.json({status:true,message:'Se este e-mail tiver uma conta, o link chega em alguns minutos.'});
    }
    const email=request.method==='POST'&&path.endsWith('/sign-in/email')?await loginEmail(request):null;
    const bucket=email?limitKey('login',email):null;
    if(bucket&&await peekLimit(bucket,LOGIN_WINDOW)>=LOGIN_FAILURES)return Response.json({message:'Muitas tentativas de senha para esta conta. Aguarde 15 minutos ou use "Esqueci minha senha".'},{status:429,headers:{'Retry-After':String(LOGIN_WINDOW)}});
    const handlers=toNextJsHandler(getAuth());
    const response=await (request.method==='GET'?handlers.GET(request):handlers.POST(request));
    if(bucket){if(response.status===401)await hitLimit(bucket,LOGIN_WINDOW);else if(response.ok)await clearLimit(bucket);}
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
