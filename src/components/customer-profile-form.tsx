'use client';
import {useEffect, useMemo, useRef, useState} from 'react';
import {useRouter} from 'next/navigation';
import Link from 'next/link';
import {ArrowLeft, ArrowRight, BadgeCheck, Building2, CircleAlert, LoaderCircle, UserRound} from 'lucide-react';
import {
  UF_LIST, formatCep, formatDocument, formatPhone, normalizeProfile, onlyDigits, validateProfile,
  type CustomerKind, type CustomerProfileErrors, type CustomerProfileField, type CustomerProfileInput,
} from '@/lib/customer-document';

type Form = Record<Exclude<CustomerProfileField, 'kind'>, string> & {kind: CustomerKind};
const EMPTY: Form = {kind: 'F', document: '', name: '', email: '', phone: '', cep: '', street: '', number: '', complement: '', district: '', city: '', state: ''};

/** Formulário do cadastro completo ("login com certificado"), pedido antes do frete e do pagamento. */
export function CustomerProfileForm({enabled, loadError, destination, account, initial, certified, onSaved}: {
  enabled: boolean; loadError: boolean; destination: string; account: {name: string; email: string};
  initial: CustomerProfileInput | null; certified: boolean;
  /** Dentro da tela de finalizar (etapa Cadastro): em vez de mudar de página, avisa que salvou. */
  onSaved?: (profile: CustomerProfileInput) => void;
}) {
  const router = useRouter();
  const [form, setForm] = useState<Form>(() => initial
    ? {...EMPTY, ...initial, document: formatDocument(initial.kind, initial.document), cep: formatCep(initial.cep), phone: formatPhone(initial.phone), email: initial.email || account.email}
    : {...EMPTY, name: account.name, email: account.email});
  const [touched, setTouched] = useState<Partial<Record<CustomerProfileField, boolean>>>({});
  const [submitted, setSubmitted] = useState(false);
  const [serverErrors, setServerErrors] = useState<CustomerProfileErrors>({});
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState('');
  const [saved, setSaved] = useState(certified);
  const [cepStatus, setCepStatus] = useState<'' | 'loading' | 'found' | 'missing'>('');
  const lastCep = useRef(onlyDigits(form.cep));

  const errors = useMemo(() => ({...validateProfile(normalizeProfile(form)), ...serverErrors}), [form, serverErrors]);
  const show = (field: CustomerProfileField) => (submitted || touched[field]) ? errors[field] : undefined;
  const set = (field: CustomerProfileField, value: string) => {
    setForm(f => ({...f, [field]: value}));
    setServerErrors(e => { const next = {...e}; delete next[field]; return next; });
    setSaved(false);
  };
  const blur = (field: CustomerProfileField) => () => setTouched(t => ({...t, [field]: true}));

  // Endereço automático pelo CEP (ViaCEP). Quem preferir pode digitar tudo à mão.
  useEffect(() => {
    const cep = onlyDigits(form.cep);
    if (form.kind !== 'F' || cep.length !== 8 || cep === lastCep.current) return;
    lastCep.current = cep;
    const controller = new AbortController();
    setCepStatus('loading');
    fetch(`https://viacep.com.br/ws/${cep}/json/`, {signal: controller.signal})
      .then(response => response.ok ? response.json() : Promise.reject(new Error()))
      .then((data: {erro?: unknown; logradouro?: string; bairro?: string; localidade?: string; uf?: string; complemento?: string}) => {
        if (data.erro) { setCepStatus('missing'); return; }
        setForm(f => ({...f,
          street: data.logradouro || f.street, district: data.bairro || f.district,
          city: data.localidade || f.city, state: data.uf && (UF_LIST as readonly string[]).includes(data.uf) ? data.uf : f.state,
        }));
        setCepStatus('found');
      })
      .catch(error => { if ((error as Error).name !== 'AbortError') setCepStatus('missing'); });
    return () => controller.abort();
  }, [form.cep, form.kind]);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitted(true); setMessage('');
    const firstInvalid = (Object.keys(errors) as CustomerProfileField[])[0];
    if (firstInvalid) {
      setMessage('Confira os campos destacados.');
      document.getElementById('cp-' + firstInvalid)?.focus();
      return;
    }
    setPending(true);
    try {
      const response = await fetch('/api/conta/certificado', {method: 'PUT', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(normalizeProfile(form))});
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        if (data.errors) setServerErrors(data.errors);
        setMessage(data.message || 'Não foi possível salvar agora. Tente novamente em instantes.');
        return;
      }
      setSaved(true);
      if (onSaved) { onSaved(normalizeProfile(form)); return; }
      if (destination !== '/minha-conta/dados') { router.push(destination); router.refresh(); return; }
      setMessage('Cadastro salvo. Tudo pronto para calcular o frete e pagar.');
      router.refresh();
    } catch { setMessage('Não foi possível conectar. Confira sua conexão e tente novamente.'); }
    finally { setPending(false); }
  }

  const field = (name: Exclude<CustomerProfileField, 'kind' | 'state'>, label: string, props: React.InputHTMLAttributes<HTMLInputElement> & {wide?: boolean; optional?: boolean; format?: (value: string) => string; hint?: string} = {}) => {
    const {wide, optional, format, hint, ...input} = props;
    const error = show(name);
    const describedBy = [error ? `cp-${name}-error` : '', hint ? `cp-${name}-hint` : ''].filter(Boolean).join(' ') || undefined;
    return <div className={'cp-field' + (wide ? ' wide' : '')}>
      <label htmlFor={'cp-' + name}>{label}{optional && <small> (opcional)</small>}</label>
      <input id={'cp-' + name} value={form[name]} onChange={e => set(name, format ? format(e.target.value) : e.target.value)} onBlur={blur(name)}
        aria-invalid={error ? true : undefined} aria-describedby={describedBy} disabled={!enabled || pending} {...input}/>
      {hint && !error && <small id={`cp-${name}-hint`} className="cp-hint">{hint}</small>}
      {error && <small id={`cp-${name}-error`} className="cp-error"><CircleAlert size={13} aria-hidden="true"/>{error}</small>}
    </div>;
  };

  const pessoa = form.kind === 'F';
  return <div className="cp">
    <header className="cp-head">
      <div>
        <h2>{onSaved ? 'Seus dados' : 'Cadastro para entrega e pagamento'}</h2>
        <p>{onSaved ? 'Confira seus dados: eles vão no pedido, na nota e no pagamento. Fica tudo salvo para as próximas compras.' : 'Sua conta já guarda seus álbuns. Para calcular o frete e emitir o pedido, a produção precisa destes dados uma única vez.'}</p>
      </div>
      <span className={'cp-status' + (saved ? ' is-done' : '')} role="status">
        {saved ? <><BadgeCheck size={16} aria-hidden="true"/>Cadastro completo (certificado)</> : <><UserRound size={16} aria-hidden="true"/>Cadastro básico</>}
      </span>
    </header>

    {loadError && <p className="ca-error" role="alert">Não foi possível carregar seu cadastro agora. Tente novamente em instantes.</p>}

    <form className="cp-card" onSubmit={submit} noValidate>
      <fieldset className="cp-kind" disabled={!enabled || pending}>
        <legend>Você compra como</legend>
        {([['F', 'Pessoa física', UserRound], ['J', 'Pessoa jurídica', Building2]] as const).map(([kind, label, Icon]) => <label key={kind} className={form.kind === kind ? 'is-active' : ''}>
          <input type="radio" name="kind" value={kind} checked={form.kind === kind} onChange={() => { setForm(f => ({...f, kind, document: formatDocument(kind, f.document)})); setServerErrors({}); setSaved(false); }}/>
          <Icon size={18} aria-hidden="true"/>{label}
        </label>)}
      </fieldset>

      <div className="cp-grid">
        {field('document', pessoa ? 'CPF' : 'CNPJ', {inputMode: pessoa ? 'numeric' : 'text', autoCapitalize: pessoa ? undefined : 'characters', autoCorrect: 'off', spellCheck: false, autoComplete: 'off', placeholder: pessoa ? '000.000.000-00' : '00.000.000/0000-00', format: v => formatDocument(form.kind, v), required: true,
          hint: pessoa ? undefined : 'Aceita CNPJ com letras. Buscamos razão social e endereço da empresa direto na Receita.'})}
        {pessoa && field('name', 'Nome completo', {autoComplete: 'name', maxLength: 100, required: true})}
        {pessoa && field('email', 'E-mail', {type: 'email', autoComplete: 'email', maxLength: 254, required: true})}
        {field('phone', 'Telefone / WhatsApp', {inputMode: 'tel', autoComplete: 'tel', placeholder: '(00) 00000-0000', format: formatPhone, optional: !pessoa, required: pessoa})}
        {pessoa && <>
          {field('cep', 'CEP', {inputMode: 'numeric', autoComplete: 'postal-code', placeholder: '00000-000', format: formatCep, required: true,
            hint: cepStatus === 'loading' ? 'Buscando endereço…' : cepStatus === 'found' ? 'Endereço preenchido pelo CEP. Confira.' : cepStatus === 'missing' ? 'Não encontramos este CEP. Preencha o endereço à mão.' : 'Preenchemos o endereço pelo CEP.'})}
          {field('street', 'Rua / avenida', {wide: true, autoComplete: 'address-line1', maxLength: 160, required: true})}
          {field('number', 'Número', {maxLength: 20, required: true, placeholder: 'Ex.: 120 ou s/n'})}
          {field('complement', 'Complemento', {optional: true, autoComplete: 'address-line2', maxLength: 80, placeholder: 'Apto, bloco…'})}
          {field('district', 'Bairro', {maxLength: 80, required: true})}
          {field('city', 'Cidade', {autoComplete: 'address-level2', maxLength: 80, required: true})}
          <div className="cp-field">
            <label htmlFor="cp-state">Estado</label>
            <select id="cp-state" value={form.state} onChange={e => set('state', e.target.value)} onBlur={blur('state')} disabled={!enabled || pending}
              aria-invalid={show('state') ? true : undefined} aria-describedby={show('state') ? 'cp-state-error' : undefined} autoComplete="address-level1" required>
              <option value="">Selecione</option>
              {UF_LIST.map(uf => <option key={uf} value={uf}>{uf}</option>)}
            </select>
            {show('state') && <small id="cp-state-error" className="cp-error"><CircleAlert size={13} aria-hidden="true"/>{show('state')}</small>}
          </div>
        </>}
      </div>

      {message && <p className={saved ? 'cp-message is-ok' : 'cp-message'} role={saved ? 'status' : 'alert'}>{message}</p>}
      {!enabled && !loadError && <p className="cp-message" role="status">O cadastro estará disponível em breve.</p>}

      <div className="cp-actions">
        {onSaved ? <Link className="ca-link" href="/carrinho"><ArrowLeft size={15} aria-hidden="true"/>Voltar ao carrinho</Link>
          : destination !== '/minha-conta/dados'
          ? <Link className="ca-link" href={destination === '/pagamento' ? '/carrinho' : destination}><ArrowLeft size={15} aria-hidden="true"/>Voltar</Link>
          : <Link className="ca-link" href="/minha-conta/dados"><ArrowLeft size={15} aria-hidden="true"/>Meus dados</Link>}
        <button type="submit" className="ca-button" disabled={!enabled || pending}>
          {pending ? <><LoaderCircle size={16} className="cp-spin" aria-hidden="true"/>Salvando…</> : <>{onSaved ? 'Salvar e ir para a entrega' : destination === '/pagamento' ? 'Salvar e continuar' : 'Salvar cadastro'}<ArrowRight size={16} aria-hidden="true"/></>}
        </button>
      </div>
      <p className="cp-privacy">Usamos estes dados só para emitir o pedido, a nota e a entrega. <Link href="/privacidade">Privacidade</Link></p>
    </form>
  </div>;
}
