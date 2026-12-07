'use client';
import {useState} from 'react';
import Link from 'next/link';
import {ArrowLeft, ArrowUpRight, Eye, EyeOff, Instagram, Mail, MessageCircle} from 'lucide-react';
import {formatWhatsapp, hasSupport, supportMailto, whatsappLink, type SupportContacts} from '@/lib/support';
import {authClient} from '@/lib/auth-client';
import './login.css';

function Panel({title, lead, children}: {title: React.ReactNode; lead: string; children: React.ReactNode}) {
  return <div className="auth-recover form-panel auth-panel">
    <span className="eyebrow">SEU ESPAÇO ZANGRAF</span>
    <h1>{title}</h1>
    <p className="auth-lead">{lead}</p>
    {children}
    <p className="form-switch"><Link className="text-link" href="/entrar"><ArrowLeft size={14} aria-hidden="true"/> Voltar para entrar</Link></p>
  </div>;
}

/** Canais da Zangraf para quem não recebeu o link, não tem mais acesso ao e-mail ou prefere falar com alguém. */
export function SupportBox({support, title = 'Precisa de ajuda?', lead = 'Não recebeu o e-mail ou não tem mais acesso a ele? A equipe Zangraf confirma seus dados e manda um link novo para você.'}: {support: SupportContacts; title?: string; lead?: string}) {
  return <aside className="auth-support" aria-label="Falar com a Zangraf">
    <strong>{title}</strong>
    <p>{lead}</p>
    {hasSupport(support)
      ? <div className="auth-support-links">
        {support.whatsapp && <a className="button zg-button auth-support-whatsapp" href={whatsappLink(support.whatsapp)} target="_blank" rel="noopener noreferrer"><MessageCircle size={17} aria-hidden="true"/> WhatsApp {formatWhatsapp(support.whatsapp)}</a>}
        {support.email && <a className="text-link" href={supportMailto(support.email)}><Mail size={15} aria-hidden="true"/> {support.email}</a>}
        {support.instagramUrl && <a className="text-link" href={support.instagramUrl} target="_blank" rel="noopener noreferrer"><Instagram size={15} aria-hidden="true"/> Instagram</a>}
      </div>
      : <p className="auth-support-empty">Os canais de atendimento estão sendo preparados. Se você usa Gmail, tente entrar com o Google na tela de entrada.</p>}
    <small>A Zangraf nunca pede sua senha. A equipe só envia um link para o e-mail da sua conta.</small>
  </aside>;
}

/** "Esqueci minha senha": envia o link por e-mail; os canais da Zangraf ficam sempre à mão, e são o caminho principal quando o e-mail não está configurado. */
export function ForgotPassword({emailEnabled, support}: {emailEnabled: boolean; support: SupportContacts}) {
  const [pending, setPending] = useState(false);
  const [sent, setSent] = useState('');
  const [error, setError] = useState('');
  if (!emailEnabled) return <Panel title={<>Esqueceu a <em>senha?</em></>} lead="Fale com a Zangraf para recuperar o acesso. A equipe confirma seus dados e manda um link para você criar uma senha nova.">
    <SupportBox support={support} title="Fale com a Zangraf" lead="Diga o e-mail da sua conta. Depois de confirmar que é você, a equipe ajuda você a entrar de novo."/>
  </Panel>;
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const email = String(new FormData(event.currentTarget).get('email')).trim();
    setPending(true); setError('');
    try {
      const result = await authClient.requestPasswordReset({email, redirectTo: '/entrar/nova-senha'});
      if (result.error) { setError(result.error.status === 429 ? 'Muitas tentativas. Aguarde alguns minutos antes de pedir outro link.' : 'Não foi possível enviar agora. Tente novamente em instantes.'); return; }
      setSent(email);
    } catch { setError('Não foi possível conectar. Confira sua conexão e tente novamente.'); }
    finally { setPending(false); }
  }
  return <Panel title={<>Esqueceu a <em>senha?</em></>} lead="Informe o e-mail da sua conta. Enviamos um link para você criar uma nova senha.">
    {sent
      ? <div className="auth-sent" role="status">
        <p className="auth-status">Se <strong>{sent}</strong> tiver uma conta na Zangraf, o link chega em alguns minutos.</p>
        <ul>
          <li>O assunto é <strong>“Crie uma nova senha na Zangraf”</strong>.</li>
          <li>Confira também as pastas spam, lixo eletrônico e promoções.</li>
          <li>O link vale por 1 hora e só funciona uma vez.</li>
        </ul>
        <button type="button" className="text-link auth-resend" onClick={() => setSent('')}>Digitei o e-mail errado ou quero pedir outro link</button>
      </div>
      : <form onSubmit={submit}>
        {error && <p role="alert" className="auth-error">{error}</p>}
        <label>E-mail<input name="email" type="email" autoComplete="email" required maxLength={254} autoFocus/></label>
        <button className="button zg-button auth-submit" disabled={pending}>{pending ? 'Enviando…' : <>Enviar link <ArrowUpRight size={18} aria-hidden="true"/></>}</button>
        <p className="auth-hint">Criou a conta com o Google? Volte e use <strong>Entrar com Google</strong>, sem senha.</p>
      </form>}
    <SupportBox support={support}/>
  </Panel>;
}

export function NewPassword({token, invalid, support}: {token: string; invalid: boolean; support: SupportContacts}) {
  const [pending, setPending] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState(invalid || !token ? 'Este link expirou ou já foi usado. Peça um novo.' : '');
  const [show, setShow] = useState(false);
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const password = String(data.get('password')), confirm = String(data.get('confirm'));
    if (password !== confirm) { setError('As duas senhas não são iguais.'); return; }
    setPending(true); setError('');
    try {
      const result = await authClient.resetPassword({newPassword: password, token});
      if (result.error) { setError(result.error.status === 429 ? 'Muitas tentativas. Aguarde um momento.' : 'Este link expirou ou já foi usado. Peça um novo.'); return; }
      setDone(true);
    } catch { setError('Não foi possível conectar. Confira sua conexão e tente novamente.'); }
    finally { setPending(false); }
  }
  return <Panel title={<>Crie uma <em>nova senha.</em></>} lead="Use pelo menos 12 caracteres.">
    {done
      ? <><p role="status" className="auth-status">Senha alterada. Agora é só entrar com a nova senha.</p><Link className="button zg-button auth-submit" href="/entrar">Entrar <ArrowUpRight size={18} aria-hidden="true"/></Link></>
      : <form onSubmit={submit}>
        {error && <p role="alert" className="auth-error">{error}{(invalid || !token) && <> <Link className="text-link" href="/entrar/recuperar">Pedir novo link</Link></>}</p>}
        <div className="auth-field">
          <label htmlFor="new-password">Nova senha</label>
          <div className="auth-password">
            <input id="new-password" name="password" type={show ? 'text' : 'password'} autoComplete="new-password" required minLength={12} maxLength={128} disabled={!token || invalid}/>
            <button type="button" aria-label={show ? 'Ocultar senha' : 'Mostrar senha'} aria-pressed={show} onClick={() => setShow(value => !value)}>{show ? <EyeOff size={18}/> : <Eye size={18}/>}</button>
          </div>
        </div>
        <label>Repita a nova senha<input name="confirm" type={show ? 'text' : 'password'} autoComplete="new-password" required minLength={12} maxLength={128} disabled={!token || invalid}/></label>
        <button className="button zg-button auth-submit" disabled={pending || !token || invalid}>{pending ? 'Salvando…' : <>Salvar nova senha <ArrowUpRight size={18} aria-hidden="true"/></>}</button>
      </form>}
    {!done && (invalid || !token || error) && <SupportBox support={support} lead="O link venceu, já foi usado ou não abre? Peça outro acima ou fale com a equipe Zangraf."/>}
  </Panel>;
}
