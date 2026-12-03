'use client';
import {useState} from 'react';
import Link from 'next/link';
import {MARKETING_LABEL, TERMS_VERSION} from '@/lib/legal';
import {SignOut} from './login';

export function TermsCheckbox({checked, onChange}: {checked: boolean; onChange: (value: boolean) => void}) {
  return <label className="zg-check"><input type="checkbox" required checked={checked} onChange={event => onChange(event.target.checked)}/><span>Li e aceito os <Link href="/termos" target="_blank">termos e condições</Link> e li a <Link href="/privacidade" target="_blank">política de privacidade</Link>.</span></label>;
}
export function AcceptTerms({destination}: {destination: string}) {
  const [terms, setTerms] = useState(false); const [marketing, setMarketing] = useState(false); const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  async function submit(event: React.FormEvent) {
    event.preventDefault(); setBusy(true); setError('');
    try {
      const response = await fetch('/api/conta/termos', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({accepted: terms, version: TERMS_VERSION, marketing})});
      if (!response.ok) throw new Error((await response.json()).message);
      window.location.assign(destination);
    } catch (cause) { setError((cause as Error).message || 'Tente novamente.'); setBusy(false); }
  }
  return <form className="zg-form" onSubmit={submit}><TermsCheckbox checked={terms} onChange={setTerms}/>
    <label className="zg-check"><input type="checkbox" checked={marketing} onChange={event => setMarketing(event.target.checked)}/>{MARKETING_LABEL}</label>
    {error && <p role="alert">{error}</p>}<button className="button zg-button" disabled={busy || !terms}>Continuar</button><SignOut/></form>;
}
