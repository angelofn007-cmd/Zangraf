'use client';
import {useCallback, useEffect, useRef, useState, type FormEvent} from 'react';
import Link from 'next/link';
import {Check, CheckCircle2, Copy, CreditCard, Landmark, LoaderCircle, Lock, QrCode, ShieldCheck} from 'lucide-react';
import {CREDIT_BRANDS, DEBIT_BRANDS, detectBrand, luhnValid, type CardBrand} from '@/lib/cielo-rules';

export type PayMethod = 'pix' | 'credit' | 'debit';
type PixView = {id: string; code: string; image: string | null; expiresAt: string; amountCents: number};
type PaymentState = {
  orderStatus: string; totalCents: number; receivedCents: number; balanceCents: number; paid: boolean; pix: PixView | null;
  last: {kind: PayMethod; outcome: 'paid' | 'pending' | 'denied' | 'cancelled'; message: string | null; label: string} | null;
};
type Session = {
  state: PaymentState; environment: 'sandbox' | 'production'; cards: boolean; installments: {installments: number; installmentCents: number}[];
  sop: {accessToken: string; script: string} | null;
  threeDs: {accessToken: string; script: string; environment: 'SDB' | 'PRD'} | null;
  billing: {document: string; name: string; email: string; phone: string; ip: string | null; street: string; complement: string; district: string; city: string; state: string; cep: string} | null;
};
type ThreeDsResult = {Cavv?: string; Xid?: string; Eci?: string; Version?: string; ReferenceId?: string};

declare global {
  interface Window {
    bpSop_silentOrderPost?: (options: Record<string, unknown>) => void;
    bpmpi_config?: () => Record<string, unknown>;
    bpmpi_load?: () => void;
    bpmpi_authenticate?: () => void;
  }
}

const money = (cents: number) => (cents / 100).toLocaleString('pt-BR', {style: 'currency', currency: 'BRL'});
const digits = (value: string) => value.replace(/\D/g, '');
const BRAND_NAMES: Record<CardBrand, string> = {Visa: 'Visa', Master: 'Mastercard', Elo: 'Elo', Amex: 'American Express', Hipercard: 'Hipercard', Diners: 'Diners', Discover: 'Discover', JCB: 'JCB', Aura: 'Aura'};

async function api<T>(url: string, body?: unknown): Promise<T> {
  const response = await fetch(url, body === undefined ? {cache: 'no-store'} : {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body)});
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(typeof data.message === 'string' ? data.message : 'Não foi possível falar com o site. Tente de novo.');
  return data as T;
}

const scripts = new Map<string, Promise<void>>();
function loadScript(src: string) {
  if (!scripts.has(src)) scripts.set(src, new Promise((resolve, reject) => {
    const tag = document.createElement('script');
    tag.src = src; tag.async = true;
    tag.onload = () => resolve();
    tag.onerror = () => { scripts.delete(src); tag.remove(); reject(new Error('Não foi possível carregar o pagamento seguro da Cielo. Confira a internet e tente de novo.')); };
    document.head.appendChild(tag);
  }));
  return scripts.get(src)!;
}

/** Manda o cartão do navegador direto para a Cielo e recebe um PaymentToken (o site nunca vê o número). */
function tokenize(accessToken: string, environment: Session['environment']) {
  return new Promise<string>((resolve, reject) => {
    if (!window.bpSop_silentOrderPost) { reject(new Error('O pagamento seguro da Cielo não carregou. Recarregue a página.')); return; }
    window.bpSop_silentOrderPost({
      accessToken, environment, language: 'PT', cvvrequired: true, enableBinQuery: false, enableVerifyCard: false, enableTokenize: false,
      onSuccess: (response: {PaymentToken?: string}) => response.PaymentToken ? resolve(response.PaymentToken) : reject(new Error('A Cielo não confirmou os dados do cartão. Tente de novo.')),
      onError: () => reject(new Error('A Cielo não aceitou os dados do cartão. Confira e tente de novo.')),
      onInvalid: (fields: {Field?: string; Message?: string}[]) => reject(new Error(fields?.[0]?.Message ? `Confira o cartão: ${fields[0].Message}` : 'Confira os dados do cartão.')),
    });
  });
}

export function CieloPayment({orderId, shortId, totalLabel, initialMethod, onPaid}: {orderId: string; shortId: string; totalLabel: string; initialMethod: PayMethod; onPaid?: () => void}) {
  const [session, setSession] = useState<Session | null>(null);
  const [state, setState] = useState<PaymentState | null>(null);
  const [loadError, setLoadError] = useState('');
  const [method, setMethod] = useState<PayMethod>(initialMethod);
  const [card, setCard] = useState({number: '', name: '', expiry: '', cvv: ''});
  const [installments, setInstallments] = useState(1);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const [tried, setTried] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const mpiHolder = useRef<HTMLDivElement>(null);
  const mpi = useRef<{loading: Promise<void> | null; auth: {resolve: (r: ThreeDsResult) => void; reject: (e: Error) => void} | null; ready: {resolve: () => void; reject: (e: Error) => void} | null}>({loading: null, auth: null, ready: null});

  // Abre a sessão de pagamento (chaves de uso único da Cielo, parcelas, situação do pedido).
  useEffect(() => {
    let alive = true;
    api<Session>('/api/pagamento/cielo/sessao', {orderId}).then(data => {
      if (!alive) return;
      setSession(data); setState(data.state);
      if (!data.cards) setMethod('pix');
      else if (initialMethod === 'debit' && !data.threeDs) setMethod('credit');
      if (data.sop) loadScript(data.sop.script).catch(() => undefined);
    }, err => alive && setLoadError((err as Error).message));
    return () => { alive = false; };
  }, [orderId, initialMethod]);

  const refresh = useCallback(async () => {
    try { setState(await api<PaymentState>(`/api/pagamento/cielo?pedido=${orderId}`)); } catch { /* tenta de novo no próximo ciclo */ }
  }, [orderId]);

  // Pix na tela ou cartão esperando o banco: pergunta a situação a cada 4 segundos.
  const waiting = Boolean(state && !state.paid && (state.pix || state.last?.outcome === 'pending'));
  useEffect(() => {
    if (!waiting) return;
    const timer = window.setInterval(() => { if (document.visibilityState === 'visible') refresh(); setNow(Date.now()); }, 4000);
    return () => window.clearInterval(timer);
  }, [waiting, refresh]);

  // Avisa quem está em volta (a etapa Pagamento da tela de finalizar) quando o pagamento é confirmado.
  const isPaid = Boolean(state?.paid);
  useEffect(() => { if (isPaid) onPaid?.(); }, [isPaid, onPaid]);

  const options = session?.installments ?? [];
  useEffect(() => { if (options.length && !options.some(o => o.installments === installments)) setInstallments(1); }, [options, installments]);

  const number = digits(card.number);
  const brand = detectBrand(number);
  const accepted = method === 'debit' ? DEBIT_BRANDS : CREDIT_BRANDS;
  const [month, year2] = card.expiry.split('/');
  const expiryOk = /^\d{2}\/\d{2}$/.test(card.expiry) && Number(month) >= 1 && Number(month) <= 12 && new Date(2000 + Number(year2), Number(month)) > new Date();
  const problems = {
    number: !luhnValid(number) ? 'Confira o número do cartão.' : !brand || !accepted.includes(brand) ? (method === 'debit' ? 'No débito aceitamos Visa, Mastercard e Elo.' : 'Aceitamos Visa, Mastercard, Elo, American Express e Aura.') : '',
    name: card.name.trim().length < 3 ? 'Escreva o nome como está no cartão.' : '',
    expiry: expiryOk ? '' : 'Validade no formato MM/AA.',
    cvv: /^\d{3,4}$/.test(card.cvv) ? '' : 'Código de 3 ou 4 dígitos no verso.',
  };
  const cardValid = !Object.values(problems).some(Boolean);
  const show = (field: keyof typeof problems) => tried && problems[field] ? problems[field] : '';

  /** Autenticação do banco (3DS), obrigatória no débito. Carrega na primeira vez. */
  function ensureMpi(threeDs: NonNullable<Session['threeDs']>) {
    if (mpi.current.loading) return mpi.current.loading;
    const fail = (message: string) => (event?: {ReturnMessage?: string}) => {
      const error = new Error(message + (event?.ReturnMessage && session?.environment === 'sandbox' ? ` (${event.ReturnMessage})` : ''));
      const pending = mpi.current.auth ?? mpi.current.ready;
      mpi.current.auth = null;
      pending?.reject(error);
    };
    window.bpmpi_config = () => ({
      onReady: () => { mpi.current.ready?.resolve(); mpi.current.ready = null; },
      onSuccess: (event: ThreeDsResult) => { mpi.current.auth?.resolve(event); mpi.current.auth = null; },
      onFailure: fail('O banco não confirmou a compra. Tente de novo ou use outra forma de pagamento.'),
      onUnenrolled: fail('Este cartão não tem a confirmação do banco para compras online. Use o crédito ou o Pix.'),
      onDisabled: fail('A confirmação do banco está indisponível agora. Use o crédito ou o Pix.'),
      onError: fail('Não foi possível falar com o banco do cartão. Tente de novo em instantes.'),
      onUnsupportedBrand: fail('Bandeira não aceita no débito. Use Visa, Mastercard ou Elo.'),
      Environment: threeDs.environment, Debug: false,
    });
    const token = document.createElement('input');
    token.type = 'hidden'; token.className = 'bpmpi_accesstoken'; token.value = threeDs.accessToken;
    mpiHolder.current?.appendChild(token);
    mpi.current.loading = new Promise<void>((resolve, reject) => {
      const timer = window.setTimeout(() => reject(new Error('A confirmação do banco demorou para carregar. Recarregue a página.')), 25_000);
      mpi.current.ready = {resolve: () => { window.clearTimeout(timer); resolve(); }, reject: e => { window.clearTimeout(timer); reject(e); }};
      loadScript(threeDs.script).then(() => window.bpmpi_load?.(), e => mpi.current.ready?.reject(e));
    }).catch(error => { mpi.current.loading = null; throw error; });
    return mpi.current.loading;
  }

  function authenticate() {
    return new Promise<ThreeDsResult>((resolve, reject) => {
      mpi.current.auth = {resolve, reject};
      window.bpmpi_authenticate?.();
    });
  }

  async function payCard(event: FormEvent) {
    event.preventDefault();
    if (busy || !session || !state) return;
    setTried(true); setError('');
    if (!cardValid) return;
    try {
      let threeDs: ThreeDsResult | null = null;
      if (method === 'debit') {
        if (!session.threeDs) throw new Error('O débito ainda não está disponível. Use o crédito ou o Pix.');
        setBusy('Preparando a confirmação do banco…');
        await ensureMpi(session.threeDs);
        setBusy('Confirme a compra na janela do seu banco…');
        threeDs = await authenticate();
      }
      setBusy('Enviando o cartão com segurança para a Cielo…');
      const fresh = await api<Session>('/api/pagamento/cielo/sessao', {orderId});
      if (fresh.state.paid) { setState(fresh.state); return; }
      if (!fresh.sop) throw new Error('O pagamento com cartão está indisponível agora. Tente o Pix ou tente de novo em instantes.');
      await loadScript(fresh.sop.script);
      const paymentToken = await tokenize(fresh.sop.accessToken, fresh.environment);
      setBusy('Aguardando a resposta do banco…');
      const result = await api<PaymentState>('/api/pagamento/cielo/cartao', {
        orderId, kind: method, installments: method === 'debit' ? 1 : installments, paymentToken, brand, last4: number.slice(-4),
        amountCents: state.balanceCents, threeDs,
      });
      setState(result);
      if (!result.paid && result.last?.outcome === 'denied') setError(result.last.message ?? 'O pagamento não foi autorizado.');
      if (result.paid) setCard({number: '', name: '', expiry: '', cvv: ''});
    } catch (err) {
      setError((err as Error).message);
    } finally { setBusy(''); setCard(c => ({...c, cvv: ''})); setTried(false); }
  }

  async function makePix() {
    if (busy) return;
    setError(''); setBusy('Gerando o QR Code do Pix…');
    try { setState(await api<PaymentState>('/api/pagamento/cielo/pix', {orderId})); }
    catch (err) { setError((err as Error).message); }
    finally { setBusy(''); }
  }

  async function copyPix(code: string) {
    try { await navigator.clipboard.writeText(code); setCopied(true); window.setTimeout(() => setCopied(false), 2500); }
    catch { setError('Não foi possível copiar. Selecione o código e copie.'); }
  }

  if (loadError) return <div className="cz-card cz-note" role="alert"><h2>Pedido #{shortId}</h2><p>{loadError}</p></div>;
  if (!session || !state) return <div className="cz-card cz-loading" role="status"><LoaderCircle className="cz-spin" size={22} aria-hidden="true"/>Abrindo o pagamento seguro…</div>;

  if (state.paid) return <div className="cz-card cz-done" role="status">
    <span className="cz-done-icon"><CheckCircle2 size={44} strokeWidth={1.5} aria-hidden="true"/></span>
    <h2>Pagamento confirmado!</h2>
    <p>Pedido <strong>#{shortId}</strong>{totalLabel ? <> · {totalLabel}</> : null}. Os álbuns seguem para a produção e você acompanha cada etapa em Meus pedidos.</p>
    <Link className="ca-button" href="/minha-conta/pedidos">Acompanhar meus pedidos</Link>
  </div>;

  const pix = state.pix;
  const pixLeft = pix ? Math.max(0, Math.floor((new Date(pix.expiresAt).getTime() - now) / 1000)) : 0;
  const methods: {id: PayMethod; label: string; icon: typeof QrCode; hint: string}[] = [
    {id: 'pix', label: 'Pix', icon: QrCode, hint: 'Aprovação na hora'},
    ...(session.cards ? [
      {id: 'credit' as const, label: 'Crédito', icon: CreditCard, hint: options.length > 1 ? `Até ${options[options.length - 1].installments}× sem juros` : 'À vista'},
      ...(session.threeDs ? [{id: 'debit' as const, label: 'Débito', icon: Landmark, hint: 'Confirmado pelo seu banco'}] : []),
    ] : []),
  ];
  const cardPending = state.last && state.last.kind !== 'pix' && state.last.outcome === 'pending';

  return <div className="cz-card">
    <header className="cz-head">
      <div><h2>Pagar pedido #{shortId}</h2><p><Lock size={13} aria-hidden="true"/>Pagamento seguro processado pela Cielo</p></div>
      <div className="cz-amount"><span>{state.receivedCents > 0 ? 'Saldo a pagar' : 'Total'}</span><strong>{money(state.balanceCents)}</strong></div>
    </header>

    <div className="cz-methods" role="radiogroup" aria-label="Forma de pagamento">
      {methods.map(({id, label, icon: Icon, hint}) => <button key={id} type="button" role="radio" aria-checked={method === id} className="cz-method" disabled={Boolean(busy)} onClick={() => { setMethod(id); setError(''); setTried(false); }}>
        <Icon size={20} aria-hidden="true"/><span><strong>{label}</strong><small>{hint}</small></span>
      </button>)}
    </div>

    {cardPending && <p className="cz-wait" role="status"><LoaderCircle className="cz-spin" size={16} aria-hidden="true"/>Estamos confirmando o pagamento com o banco. Não pague de novo; esta página atualiza sozinha.</p>}

    {method === 'pix' ? <section className="cz-pix" aria-label="Pix">
      {pix ? <>
        <div className="cz-qr">{pix.image ? <img src={`data:image/png;base64,${pix.image}`} alt="QR Code do Pix" width={220} height={220}/> : <QrCode size={64} aria-hidden="true"/>}</div>
        <div className="cz-pix-side">
          <ol className="cz-pix-steps">
            <li>Abra o aplicativo do seu banco e escolha <strong>Pix</strong>.</li>
            <li>Leia o QR Code ou use o <strong>Pix copia e cola</strong>.</li>
            <li>Confirme {money(pix.amountCents)}. A confirmação aparece aqui sozinha.</li>
          </ol>
          <label className="cz-field">Pix copia e cola<textarea readOnly rows={3} value={pix.code} onFocus={e => e.currentTarget.select()}/></label>
          <button type="button" className="ca-button cz-copy" onClick={() => copyPix(pix.code)}>{copied ? <><Check size={17} aria-hidden="true"/>Copiado</> : <><Copy size={17} aria-hidden="true"/>Copiar código</>}</button>
          <p className="cz-wait" role="status"><LoaderCircle className="cz-spin" size={16} aria-hidden="true"/>{pixLeft > 0 ? `Aguardando o pagamento · vale por mais ${Math.floor(pixLeft / 60)}:${String(pixLeft % 60).padStart(2, '0')}` : 'Este QR Code venceu.'}</p>
          {pixLeft === 0 && <button type="button" className="cz-link" onClick={makePix} disabled={Boolean(busy)}>Gerar um novo QR Code</button>}
        </div>
      </> : <div className="cz-pix-start">
        <p>O QR Code vale por 30 minutos. Assim que o banco confirmar, o pedido segue para a produção.</p>
        <button type="button" className="ca-button" onClick={makePix} disabled={Boolean(busy)}><QrCode size={18} aria-hidden="true"/>Gerar QR Code Pix</button>
      </div>}
    </section> : <form className="cz-form" onSubmit={payCard} noValidate>
      <label className="cz-field cz-wide">Número do cartão
        <span className="cz-input-brand">
          <input value={card.number} inputMode="numeric" autoComplete="cc-number" placeholder="0000 0000 0000 0000" maxLength={23} aria-invalid={Boolean(show('number'))}
            onChange={e => setCard(c => ({...c, number: digits(e.target.value).slice(0, 19).replace(/(\d{4})(?=\d)/g, '$1 ')}))}/>
          {brand && <em>{BRAND_NAMES[brand]}</em>}
        </span>
        {show('number') && <small className="cz-error">{show('number')}</small>}
      </label>
      <label className="cz-field cz-wide">Nome impresso no cartão
        <input value={card.name} autoComplete="cc-name" placeholder="Como está no cartão" maxLength={60} aria-invalid={Boolean(show('name'))} onChange={e => setCard(c => ({...c, name: e.target.value.toUpperCase()}))}/>
        {show('name') && <small className="cz-error">{show('name')}</small>}
      </label>
      <label className="cz-field">Validade
        <input value={card.expiry} inputMode="numeric" autoComplete="cc-exp" placeholder="MM/AA" maxLength={5} aria-invalid={Boolean(show('expiry'))}
          onChange={e => { const d = digits(e.target.value).slice(0, 4); setCard(c => ({...c, expiry: d.length > 2 ? `${d.slice(0, 2)}/${d.slice(2)}` : d})); }}/>
        {show('expiry') && <small className="cz-error">{show('expiry')}</small>}
      </label>
      <label className="cz-field">Código de segurança
        <input value={card.cvv} inputMode="numeric" autoComplete="cc-csc" placeholder="CVV" maxLength={4} aria-invalid={Boolean(show('cvv'))} onChange={e => setCard(c => ({...c, cvv: digits(e.target.value).slice(0, 4)}))}/>
        {show('cvv') && <small className="cz-error">{show('cvv')}</small>}
      </label>
      {method === 'credit' && <label className="cz-field cz-wide">Parcelas
        <select value={installments} onChange={e => setInstallments(Number(e.target.value))}>
          {options.map(o => <option key={o.installments} value={o.installments}>{o.installments === 1 ? `À vista · ${money(o.installmentCents)}` : `${o.installments}× de ${money(o.installmentCents)} sem juros`}</option>)}
        </select>
      </label>}
      <button type="submit" className="ca-button cz-pay" disabled={Boolean(busy) || Boolean(cardPending)}><Lock size={17} aria-hidden="true"/>Pagar {money(state.balanceCents)}</button>
      <p className="cz-safe"><ShieldCheck size={14} aria-hidden="true"/>Os dados do cartão vão direto para a Cielo. A Zangraf não vê nem guarda o número do cartão.</p>
    </form>}

    {busy && <p className="cz-busy" role="status"><LoaderCircle className="cz-spin" size={16} aria-hidden="true"/>{busy}</p>}
    {error && <p className="cz-alert" role="alert">{error}</p>}
    {session.environment === 'sandbox' && <p className="cz-sandbox">Ambiente de teste da Cielo: nenhum valor é cobrado de verdade.</p>}

    {/* Campos lidos pelos scripts da Cielo (sem "name": nunca são enviados ao site). */}
    <div hidden aria-hidden="true">
      <input className="bp-sop-cardtype" readOnly value={method === 'debit' ? 'debitCard' : 'creditCard'}/>
      <input className="bp-sop-cardholdername" readOnly value={card.name.trim()}/>
      <input className="bp-sop-cardnumber bpmpi_cardnumber" readOnly value={number}/>
      <input className="bp-sop-cardexpirationdate" readOnly value={expiryOk ? `${month}/20${year2}` : ''}/>
      <input className="bp-sop-cardcvv" readOnly value={card.cvv}/>
      <input className="bpmpi_auth" readOnly value="true"/>
      <input className="bpmpi_auth_notifyonly" readOnly value="false"/>
      <input className="bpmpi_transaction_mode" readOnly value="S"/>
      <input className="bpmpi_merchant_url" readOnly value={typeof window === 'undefined' ? '' : window.location.origin}/>
      <input className="bpmpi_ordernumber" readOnly value={orderId.replace(/-/g, '').slice(0, 16)}/>
      <input className="bpmpi_currency" readOnly value="BRL"/>
      <input className="bpmpi_totalamount" readOnly value={state.balanceCents}/>
      <input className="bpmpi_installments" readOnly value="1"/>
      <input className="bpmpi_paymentmethod" readOnly value="Debit"/>
      <input className="bpmpi_cardexpirationmonth" readOnly value={expiryOk ? month : ''}/>
      <input className="bpmpi_cardexpirationyear" readOnly value={expiryOk ? `20${year2}` : ''}/>
      <input className="bpmpi_order_productcode" readOnly value="PHY"/>
      <input className="bpmpi_device_channel" readOnly value="Browser"/>
      {session.billing && <>
        <input className="bpmpi_billto_customerid" readOnly value={session.billing.document}/>
        <input className="bpmpi_billto_contactname" readOnly value={session.billing.name}/>
        <input className="bpmpi_billto_email" readOnly value={session.billing.email}/>
        <input className="bpmpi_billto_phonenumber" readOnly value={session.billing.phone}/>
        <input className="bpmpi_billto_street1" readOnly value={session.billing.street}/>
        <input className="bpmpi_billto_street2" readOnly value={[session.billing.complement, session.billing.district].filter(Boolean).join(' - ')}/>
        <input className="bpmpi_billto_city" readOnly value={session.billing.city}/>
        <input className="bpmpi_billto_state" readOnly value={session.billing.state}/>
        <input className="bpmpi_billto_zipcode" readOnly value={session.billing.cep}/>
        <input className="bpmpi_billto_country" readOnly value="BR"/>
        {session.billing.ip && <input className="bpmpi_device_ipaddress" readOnly value={session.billing.ip}/>}
      </>}
      <div ref={mpiHolder}/>
    </div>
  </div>;
}
