'use client';
import {useState} from 'react';
import Link from 'next/link';
import {ArrowLeft, ArrowUpRight, Eye, EyeOff, MessageCircle} from 'lucide-react';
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

/** "Esqueci minha senha": envia o link por e-mail, ou orienta a falar com a equipe quando o e-mail não está configurado. */
export function ForgotPassword({emailEnabled, whatsapp}: {emailEnabled: boolean; whatsapp: string}) {
  const [pending, setPending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');
  if (!emailEnabled) return <Panel title={<>Esqueceu a <em>senha?</em></>} lead="Fale com a Zangraf pelo WhatsApp para recuperar o acesso. A equipe confirma seus dados e ajuda você a entrar de novo.">
    {whatsapp
      ? <a className="button zg-button auth-submit" href={'https://wa.me/' + whatsapp + '?text=' + encodeURIComponent('Olá! Esqueci a senha da minha conta Zangraf.')} target="_blank" rel="noopener noreferrer"><MessageCircle size={18} aria-hidden="true"/> Falar pelo WhatsApp</a>
      : <p role="status" className="auth-status">Use os contatos no rodapé do site para falar com a equipe.</p>}
  </Panel>;
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const email = String(new FormData(event.currentTarget).get('email')).trim();
    setPending(true); setError('');
    try {
      const result = await authClient.requestPasswordReset({email, redirectTo: '/entrar/nova-senha'});
      if (result.error) { setError(result.error.status === 429 ? 'Muitas tentativas. Aguarde um momento antes de tentar novamente.' : 'Não foi possível enviar agora. Tente novamente em instantes.'); return; }
      setSent(true);
    } catch { setError('Não foi possível conectar. Confira sua conexão e tente novamente.'); }
    finally { setPending(false); }
  }
  return <Panel title={<>Esqueceu a <em>senha?</em></>} lead="Informe o e-mail da sua conta. Enviamos um link para você criar uma nova senha.">
    {sent
      ? <p role="status" className="auth-status">Se este e-mail tiver uma conta, o link chega em alguns minutos. Confira também a caixa de spam.</p>
      : <form onSubmit={submit}>
        {error && <p role="alert" className="auth-error">{error}</p>}
        <label>E-mail<input name="email" type="email" autoComplete="email" required maxLength={254}/></label>
        <button className="button zg-button auth-submit" disabled={pending}>{pending ? 'Enviando…' : <>Enviar link <ArrowUpRight size={18} aria-hidden="true"/></>}</button>
      </form>}
  </Panel>;
}

export function NewPassword({token, invalid}: {token: string; invalid: boolean}) {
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
  </Panel>;
}
