'use client';
import {useState} from 'react';
import {AI_LABEL, MARKETING_LABEL} from '@/lib/legal';
import {deleteProject, listProjects} from '@/lib/layout-projects';
import {writeCart} from '@/lib/cart';

export function PrivacySettings(initial: {marketing: boolean; ai: boolean}) {
  const [state, setState] = useState(initial); const [message, setMessage] = useState(''); const [email, setEmail] = useState(''); const [busy, setBusy] = useState(false);
  async function change(kind: 'marketing' | 'ai', granted: boolean) {
    setBusy(true); setMessage('');
    try {
      const response = await fetch('/api/conta/preferencias', {method: 'PUT', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({kind, granted})});
      if (!response.ok) throw new Error();
      setState(previous => ({...previous, [kind]: granted})); setMessage('Escolha salva.');
    } catch { setMessage('Não foi possível salvar. Tente novamente.'); } finally { setBusy(false); }
  }
  async function remove(event: React.FormEvent) {
    event.preventDefault();
    if (!window.confirm('Excluir sua conta? Isso não pode ser desfeito.')) return;
    setBusy(true); setMessage('');
    try {
      // Os ids são lidos antes: depois da exclusão não há mais conta para identificar os álbuns.
      const local = await listProjects().catch(() => []);
      const response = await fetch('/api/conta/dados', {method: 'DELETE', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({email})});
      const result = await response.json();
      if (!response.ok) throw new Error(result.message);
      for (const project of local) await deleteProject(project.id).catch(() => undefined);
      try { writeCart([]); } catch { /* opcional */ }
      window.alert(result.keptOrders ? 'Conta excluída. Os pedidos já feitos foram mantidos conforme a política de privacidade.' : 'Conta excluída.');
      window.location.assign('/');
    } catch (error) { setMessage((error as Error).message || 'Não foi possível excluir. Tente novamente.'); setBusy(false); }
  }
  return <div>
    <h2>Privacidade</h2>
    <label className="zg-check"><input type="checkbox" checked={state.marketing} disabled={busy} onChange={event => void change('marketing', event.target.checked)}/>{MARKETING_LABEL}</label>
    <label className="zg-check"><input type="checkbox" checked={state.ai} disabled={busy} onChange={event => void change('ai', event.target.checked)}/>{AI_LABEL}</label>
    <p role="status">{message}</p>
    <p><a className="ca-button" href="/api/conta/dados" download>Baixar meus dados</a></p>
    <form className="zg-form ca-privacy-danger" onSubmit={remove}><h3>Excluir minha conta</h3>
      <p>Apaga login, cadastro, álbuns neste navegador e prévias. Pedidos já feitos são mantidos quando necessário, sem o nome e o e-mail da conta. O endereço do pedido continua nele.</p>
      <label>Digite seu e-mail para confirmar<input type="email" required autoComplete="off" value={email} onChange={event => setEmail(event.target.value)}/></label>
      <button className="ca-button" disabled={busy || !email}>Excluir conta</button></form>
  </div>;
}
