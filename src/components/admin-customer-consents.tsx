'use client';
import {useState} from 'react';
import {Info} from 'lucide-react';
import {adminApi} from './admin-ui';
type Entry = {kind: 'terms' | 'marketing' | 'ai'; granted: boolean; version: string; source: string; created_at: string};
const NAMES = {terms: 'Termos', marketing: 'E-mails de novidades', ai: 'Uso em IA'};
/** Ícone que mostra o que o cliente aceitou e quando. */
export function AdminCustomerConsents({id, name}: {id: string; name: string}) {
  const [data, setData] = useState<{history: Entry[]; marketing: boolean} | null>(null); const [open, setOpen] = useState(false); const [error, setError] = useState('');
  async function toggle() { if (open) { setOpen(false); return; } setOpen(true); setError(''); try { setData(await adminApi(`clientes/${encodeURIComponent(id)}/consentimentos`)); } catch (cause) { setError((cause as Error).message); } }
  return <><button type="button" className="aw-button aw-secondary ax-small" aria-expanded={open} aria-label={'Ver aceites de ' + name} title="Ver aceites" onClick={() => void toggle()}><Info size={15} aria-hidden="true"/></button>
    {open && <div role="region" aria-label={'Aceites de ' + name}>{error ? <p role="alert">{error}</p> : !data ? <p>Carregando…</p> : <><p>Lista de e-mails: <strong>{data.marketing ? 'inscrito' : 'não inscrito'}</strong></p>{data.history.length ? <ul>{data.history.map((item, index) => <li key={index}>{NAMES[item.kind]}: {item.granted ? 'aceitou' : 'cancelou'} · {new Date(item.created_at).toLocaleString('pt-BR', {timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'medium'})} · versão {item.version} · {item.source}</li>)}</ul> : <p>Nenhum aceite registrado.</p>}</>}</div>}</>;
}
