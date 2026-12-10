'use client';
import {useEffect, useRef, useState} from 'react';
import Link from 'next/link';
import {readConsent, saveConsent, type Category} from '@/lib/cookie-consent';
import './legal.css';
const OPEN_EVENT = 'zangraf-open-cookies';
const NAMES: {id: Category; label: string}[] = [{id: 'analytics', label: 'Analytics: entender o uso do site'}, {id: 'marketing', label: 'Marketing: medir e mostrar propaganda'}, {id: 'personalization', label: 'Personalização: adaptar conteúdo'}];
const NONE = {analytics: false, marketing: false, personalization: false};

export function CookieSettingsButton() { return <button type="button" onClick={() => window.dispatchEvent(new Event(OPEN_EVENT))}>Preferências de cookies</button>; }

/** Banner: "Aceitar todos" em destaque, "Recusar" como botão visível e mais discreto, "Personalizar" como link. Tudo opcional começa desligado. */
export function CookieConsent() {
  const [open, setOpen] = useState(false);
  const [custom, setCustom] = useState(false);
  const [choice, setChoice] = useState(NONE);
  const [error, setError] = useState('');
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (!readConsent()) setOpen(true);
    const show = () => { const saved = readConsent(); setChoice(saved ? {analytics: saved.analytics, marketing: saved.marketing, personalization: saved.personalization} : NONE); setCustom(true); setOpen(true); requestAnimationFrame(() => title.current?.focus()); };
    window.addEventListener(OPEN_EVENT, show);
    return () => window.removeEventListener(OPEN_EVENT, show);
  }, []);
  function save(next: typeof NONE) {
    try { const revoked = saveConsent(next); setOpen(false); setCustom(false); if (revoked) window.location.reload(); }
    catch { setError('Seu navegador não deixou salvar. Os itens opcionais continuam desligados.'); }
  }
  if (!open) return null;
  return <section className="zg-consent" role="region" aria-labelledby="zg-consent-title">
    <h2 id="zg-consent-title" ref={title} tabIndex={-1}>Cookies</h2>
    <p>Usamos o necessário para o site funcionar. O restante só liga se você permitir. <Link href="/cookies">Saiba mais</Link></p>
    {custom && <fieldset style={{border: 0, padding: 0, margin: 0}}><legend>Suas escolhas</legend>
      <label className="zg-check"><input type="checkbox" checked disabled readOnly/>Essenciais: sempre ligados</label>
      {NAMES.map(item => <label className="zg-check" key={item.id}><input type="checkbox" checked={choice[item.id]} onChange={event => setChoice({...choice, [item.id]: event.target.checked})}/>{item.label}</label>)}</fieldset>}
    {error && <p role="alert">{error}</p>}
    <div className="zg-consent-actions">
      <button type="button" className="zg-consent-accept" onClick={() => save({analytics: true, marketing: true, personalization: true})}><span className="zg-glow" aria-hidden="true"/><span className="zg-ring" aria-hidden="true"/>Aceitar todos</button>
      {custom
        ? <button type="button" className="zg-consent-secondary" onClick={() => save(choice)}>Salvar escolhas</button>
        : <button type="button" className="zg-consent-secondary" onClick={() => save(NONE)}>Recusar opcionais</button>}
    </div>
    {custom
      ? <button type="button" className="zg-consent-link" onClick={() => save(NONE)}>Recusar opcionais</button>
      : <button type="button" className="zg-consent-link" onClick={() => setCustom(true)}>Personalizar</button>}
  </section>;
}
