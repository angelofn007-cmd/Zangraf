'use client';
import {useState} from 'react';
import {MAX_FILES, MAX_FILE_BYTES, RELATIONS} from '@/lib/ip-reports';
export function IpReportForm() {
  const [busy, setBusy] = useState(false); const [error, setError] = useState(''); const [result, setResult] = useState<{protocol: string; emailed: boolean} | null>(null);
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); const form = new FormData(event.currentTarget);
    const files = form.getAll('files') as File[];
    if (files.length > MAX_FILES || files.some(file => file.size > MAX_FILE_BYTES)) { setError('Envie até 3 arquivos de 5 MB.'); return; }
    setBusy(true); setError('');
    try { const response = await fetch('/api/direitos-autorais', {method: 'POST', body: form}); const data = await response.json(); if (!response.ok) throw new Error(data.message); setResult(data); }
    catch (cause) { setError((cause as Error).message || 'Tente novamente.'); } finally { setBusy(false); }
  }
  if (result) return <div role="status"><h2>Denúncia recebida</h2><p>Protocolo: <strong>{result.protocol}</strong></p><p>{result.emailed ? 'Enviamos a confirmação por e-mail.' : 'Anote este protocolo. A confirmação por e-mail não pôde ser enviada agora.'}</p></div>;
  return <form className="zg-form" onSubmit={submit}>
    <label>Seu nome<input name="name" required minLength={3} maxLength={120} autoComplete="name"/></label>
    <label>Seu e-mail<input name="email" type="email" required maxLength={254} autoComplete="email"/></label>
    <label>Qual é a sua relação?<select name="relation" required defaultValue=""><option value="" disabled>Selecione</option>{Object.entries(RELATIONS).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label>
    <label>Obra ou marca protegida<textarea name="work" required minLength={5} maxLength={2000} rows={3}/></label>
    <label>Onde está o conteúdo? (link ou descrição)<textarea name="location" required minLength={5} maxLength={2000} rows={2}/></label>
    <label>O que aconteceu?<textarea name="details" required minLength={10} maxLength={5000} rows={5}/></label>
    <label>Evidências (até 3 arquivos JPG, PNG ou PDF, 5 MB cada)<input type="file" name="files" multiple accept=".jpg,.jpeg,.png,.pdf"/></label>
    <div className="zg-hp" aria-hidden="true"><input name="site" tabIndex={-1} autoComplete="off"/></div>
    <label className="zg-check"><input type="checkbox" name="truth" required/>Declaro que as informações são verdadeiras, até onde sei.</label>
    {error && <p role="alert">{error}</p>}<button className="button zg-button" disabled={busy}>{busy ? 'Enviando…' : 'Enviar denúncia'}</button></form>;
}
