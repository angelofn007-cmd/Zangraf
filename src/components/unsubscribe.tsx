'use client';
import {useState} from 'react';
export function Unsubscribe({token}: {token: string}) {
  const [message, setMessage] = useState(''); const [busy, setBusy] = useState(false); const [done, setDone] = useState(false);
  async function cancel() {
    setBusy(true);
    try { const response = await fetch('/api/cancelar-emails?token=' + encodeURIComponent(token), {method: 'POST'}); setDone(response.ok); setMessage((await response.json()).message); }
    catch { setMessage('Não foi possível cancelar agora. Tente novamente.'); } finally { setBusy(false); }
  }
  return <>{!done && <><p>Você não receberá mais novidades da Zangraf.</p><button type="button" className="button zg-button" disabled={busy} onClick={() => void cancel()}>Cancelar inscrição</button></>}<p role="status">{message}</p></>;
}
