'use client';
import {useEffect, useMemo, useRef, useState} from 'react';
import Link from 'next/link';
import {ArrowLeft, ArrowRight, ArrowUpRight, Banknote, Check, ShieldCheck, Package, CircleAlert, LoaderCircle, Truck, CalendarClock, MapPin, Factory, PackageCheck} from 'lucide-react';
import {readCart, type CartItem} from '@/lib/cart';
import {productPrice} from '@/lib/pricing';
import {isPersonalizable, products} from '@/lib/products';
import {ProductVisual} from './product-card';
import {CameraArt} from './camera-art';
import {submitOrder} from './order-submit';
import {CieloPayment} from './cielo-payment';
import {UNPAID_DAYS} from '@/lib/order-expiry';
import type {CustomerProfileInput} from '@/lib/customer-document';
import {UF_LIST, isValidUf} from '@/lib/customer-document';
import {PersonalizedNotice} from './personalized-notice';
import {addBusinessDays, arrivalDate, isPickup, PRODUCTION_DAYS, shortDate, type CepAddress, type ShippingOption} from '@/lib/shipping';
import {ShippingIcon, ShippingName} from './shipping-icons';
import './checkout-fields.css';

/** Cadastro do cliente, só para preencher a entrega (null quando o login não está configurado). */
export type CheckoutProfile = {accountName: string; initial: CustomerProfileInput | null};

const money = (cents: number) => (cents / 100).toLocaleString('pt-BR', {style: 'currency', currency: 'BRL'});
const onlyDigits = (value: string) => value.replace(/\D/g, '');
const formatCep = (value: string) => onlyDigits(value).slice(0, 8).replace(/^(\d{5})(\d)/, '$1-$2');
const formatPhone = (value: string) => {
  const d = onlyDigits(value).slice(0, 11);
  if (d.length <= 2) return d;
  if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
};

/** Pagamento pelo site (Cielo): null quando desligado. */
export type OnlinePayment = {card: boolean; debit: boolean} | null;

/** Cotação do frete na entrega. 'none': sem opções (a equipe combina); 'error': falhou, pode tentar de novo. */
type Quote = {state: 'idle' | 'loading' | 'ok' | 'none' | 'error'; options: ShippingOption[]; message?: string};

type Step = 'entrega' | 'pagamento';
/** Busca do endereço pelo CEP. */
type CepLookup = {state: 'idle' | 'loading' | 'ok' | 'not_found'; address?: CepAddress};
type DeliveryForm = {name: string; phone: string; cep: string; address: string; number: string; complement: string; district: string; city: string; state: string; notes: string};

/** Entrega preenchida com o cadastro (pessoa física: endereço completo; empresa: só nome e telefone). Continua editável. */
function deliveryFrom(profile: CustomerProfileInput | null, accountName: string): DeliveryForm {
  const empty: DeliveryForm = {name: '', phone: '', cep: '', address: '', number: '', complement: '', district: '', city: '', state: '', notes: ''};
  if (!profile) return {...empty, name: accountName};
  if (profile.kind !== 'F') return {...empty, name: accountName, phone: formatPhone(profile.phone)};
  return {...empty, name: profile.name, phone: formatPhone(profile.phone), cep: formatCep(profile.cep), address: profile.street, number: profile.number,
    complement: profile.complement, district: profile.district, city: profile.city, state: profile.state};
}

const STEPS = [['entrega', 'Entrega', Truck], ['pagamento', 'Pagamento', Banknote]] as const;

export function Checkout({enabled, profile, online = null}: {enabled: boolean; profile: CheckoutProfile | null; online?: OnlinePayment}) {
  const [items, setItems] = useState<CartItem[]>([]);
  const [ready, setReady] = useState(false);
  const [step, setStep] = useState<Step>('entrega');
  const [form, setForm] = useState<DeliveryForm>(() => deliveryFrom(profile?.initial ?? null, profile?.accountName ?? ''));
  // O CEP que veio do cadastro já tem endereço: só busca quando a pessoa digita outro.
  const [cepLookup, setCepLookup] = useState<CepLookup>({state: 'idle'});
  const cepDone = useRef(onlyDigits(form.cep));
  const today = useMemo(() => new Date(), []);
  const [touched, setTouched] = useState<Partial<Record<keyof typeof form, boolean>>>({});
  const [triedNext, setTriedNext] = useState(false);
  const [approved, setApproved] = useState(false);
  const [noticeAccepted, setNoticeAccepted] = useState(false);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [progress, setProgress] = useState('');
  const [error, setError] = useState('');
  const [orderId, setOrderId] = useState('');
  // Pedido salvo (arquivos enviados, aguardando pagamento): a entrega fica travada.
  const [saved, setSaved] = useState(false);
  const [paid, setPaid] = useState(false);
  const [quote, setQuote] = useState<Quote>({state: 'idle', options: []});
  const [shippingCode, setShippingCode] = useState('');
  const [quoteTry, setQuoteTry] = useState(0);
  const set = (key: keyof typeof form) => (value: string) => setForm(f => ({...f, [key]: value}));

  useEffect(() => { try { setItems(readCart()); } catch { setError('Não foi possível ler o carrinho neste navegador.'); } setReady(true); }, []);
  // Não deixa fechar a aba no meio do envio dos arquivos.
  useEffect(() => {
    if (!busy) return;
    const prevent = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', prevent);
    // No celular, a tela apagando pausa o envio: pede para ela ficar acesa enquanto os arquivos sobem
    // (o pedido cai quando a aba sai da frente, então é refeito quando ela volta). Sem suporte, só não pede.
    let lock: {release: () => Promise<void>} | null = null, active = true;
    const keepAwake = () => {
      if (document.visibilityState !== 'visible') return;
      const wakeLock = (navigator as Navigator & {wakeLock?: {request: (type: 'screen') => Promise<{release: () => Promise<void>}>}}).wakeLock;
      wakeLock?.request('screen').then(sentinel => { if (active) lock = sentinel; else void sentinel.release().catch(() => {}); }).catch(() => {});
    };
    keepAwake();
    document.addEventListener('visibilitychange', keepAwake);
    return () => {
      active = false;
      window.removeEventListener('beforeunload', prevent);
      document.removeEventListener('visibilitychange', keepAwake);
      void lock?.release().catch(() => {});
    };
  }, [busy]);

  const entries = useMemo(() => items.map(item => ({item, product: item.product || products.find(p => p.id === item.productId)})), [items]);
  const unavailable = entries.some(({item, product}) => !product || product.isDemo || productPrice(product, item.configuration) === null);
  const subtotal = entries.reduce((sum, {item, product}) => sum + (product ? productPrice(product, item.configuration) ?? 0 : 0) * item.quantity, 0);
  const personalized = entries.some(({product}) => product && isPersonalizable(product));
  const quantity = items.reduce((sum, item) => sum + item.quantity, 0);
  const cepDigits = onlyDigits(form.cep);
  const quoteItems = useMemo(() => JSON.stringify(items.map(item => ({productId: item.productId, configuration: item.configuration, quantity: item.quantity}))), [items]);
  // Calcula o frete quando o CEP fica completo (e de novo se o carrinho ou o CEP mudar).
  useEffect(() => {
    if (!enabled || unavailable || cepDigits.length !== 8 || quoteItems === '[]') { setQuote({state: 'idle', options: []}); return; }
    const controller = new AbortController();
    setQuote(q => ({...q, state: 'loading'}));
    const timer = setTimeout(async () => {
      try {
        const response = await fetch('/api/frete', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({cep: cepDigits, items: JSON.parse(quoteItems)}), signal: controller.signal});
        const data = await response.json().catch(() => ({}));
        const options: ShippingOption[] = Array.isArray(data.options) ? data.options : [];
        if (!response.ok || data.status === 'error') setQuote({state: 'error', options: [], message: data.message || 'Não conseguimos calcular o frete agora.'});
        else if (data.status === 'ok' && options.length) {
          setQuote({state: 'ok', options});
          setShippingCode(code => options.some(option => option.code === code) ? code : options[0].code);
        } else setQuote({state: 'none', options: [], message: data.status === 'ok'
          ? 'Não encontramos opções de frete para este CEP. Confira o CEP; se estiver certo, a equipe combina o frete com você no WhatsApp.'
          : 'O frete deste pedido será confirmado pela equipe no WhatsApp.'});
      } catch {
        if (!controller.signal.aborted) setQuote({state: 'error', options: [], message: 'Não conseguimos calcular o frete agora.'});
      }
    }, 450);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [enabled, unavailable, cepDigits, quoteItems, quoteTry]);
  // Endereço pelo CEP (Frenet/ViaCEP): preenche rua, bairro, cidade e estado; número e complemento ficam com a pessoa.
  useEffect(() => {
    if (!enabled || cepDigits.length !== 8 || cepDigits === cepDone.current) { if (cepDigits.length !== 8) setCepLookup({state: 'idle'}); return; }
    const controller = new AbortController();
    setCepLookup({state: 'loading'});
    const timer = setTimeout(async () => {
      try {
        const response = await fetch('/api/cep?cep=' + cepDigits, {signal: controller.signal});
        const data = await response.json().catch(() => ({}));
        cepDone.current = cepDigits;
        if (data.status !== 'ok' || !data.address) { setCepLookup({state: response.ok ? 'not_found' : 'idle'}); return; }
        const address: CepAddress = data.address;
        setCepLookup({state: 'ok', address});
        setForm(f => ({...f, address: address.street || f.address, district: address.district || f.district, city: address.city, state: isValidUf(address.state) ? address.state : f.state}));
      } catch { if (!controller.signal.aborted) { cepDone.current = cepDigits; setCepLookup({state: 'idle'}); } }
    }, 300);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [enabled, cepDigits]);
  const shipping = quote.state === 'ok' ? quote.options.find(option => option.code === shippingCode) : undefined;
  // Etiquetas nas opções: a mais barata e a mais rápida entre as transportadoras.
  const carriers = quote.options.filter(option => !isPickup(option));
  const cheapest = carriers.length > 1 ? carriers.reduce((a, b) => b.priceCents < a.priceCents ? b : a).code : '';
  const timed = carriers.filter(option => option.days !== null);
  const fastest = timed.length > 1 ? timed.reduce((a, b) => (b.days as number) < (a.days as number) ? b : a).code : '';
  const arrival = shipping ? arrivalDate(shipping, today) : null;
  const productionEnd = addBusinessDays(today, PRODUCTION_DAYS);
  const total = subtotal + (shipping?.priceCents ?? 0);
  // Cada campo explica o que falta; o botão só libera quando a entrega está completa.
  const deliveryErrors: Partial<Record<keyof typeof form, string>> = {};
  if (form.name.trim().length < 3) deliveryErrors.name = 'Informe o nome de quem vai receber.';
  if (onlyDigits(form.phone).length < 10) deliveryErrors.phone = 'Informe o telefone com DDD.';
  if (onlyDigits(form.cep).length !== 8) deliveryErrors.cep = 'O CEP tem 8 números.';
  if (form.address.trim().length < 4) deliveryErrors.address = 'Informe a rua ou avenida.';
  if (!form.number.trim()) deliveryErrors.number = 'Informe o número (ou "s/n").';
  if (form.district.trim().length < 2) deliveryErrors.district = 'Informe o bairro.';
  if (form.city.trim().length < 2) deliveryErrors.city = 'Informe a cidade.';
  if (!isValidUf(form.state)) deliveryErrors.state = 'Escolha o estado.';
  const deliveryReady = !Object.keys(deliveryErrors).length;
  const fieldError = (key: keyof typeof form) => (triedNext || touched[key]) ? deliveryErrors[key] : undefined;
  const touch = (key: keyof typeof form) => () => setTouched(t => ({...t, [key]: true}));
  const invalid = (key: keyof typeof form) => fieldError(key) ? {'aria-invalid': true as const, 'aria-describedby': 'pay-' + key + '-error'} : {};
  const errorText = (key: keyof typeof form) => fieldError(key) && <small id={'pay-' + key + '-error'} className="zg-pay-field-error"><CircleAlert size={12} aria-hidden="true"/>{fieldError(key)}</small>;
  const missing = Object.keys(deliveryErrors).length;
  const deliveryDone = deliveryReady && quote.state !== 'loading' && !(quote.state === 'ok' && !shipping);
  const confirmDone = approved && (!personalized || noticeAccepted);
  const complete: Record<Step, boolean> = {entrega: saved, pagamento: paid};
  // Depois de salvo, o pedido não muda mais: só o pagamento fica aberto.
  const canOpen = (next: Step) => !busy && (saved ? next === 'pagamento' : next === 'entrega');
  const openStep = (next: Step) => {
    if (!canOpen(next) || next === step) return;
    setError(''); setStep(next);
    window.scrollTo({top: 0, behavior: 'smooth'});
  };

  /** Salva o pedido (cria, envia os arquivos e confirma) e abre o pagamento. Chamado de novo, retoma o envio. */
  async function saveOrder() {
    if (busyRef.current) return;
    if (!deliveryReady) {
      setTriedNext(true);
      document.getElementById('pay-' + Object.keys(deliveryErrors)[0])?.focus();
      return;
    }
    if (quote.state === 'loading') { setError('Aguarde o cálculo do frete.'); return; }
    if (quote.state === 'ok' && !shipping) { setError('Escolha uma opção de frete.'); return; }
    if (!approved) { setError('Confirme que revisou os álbuns e os dados do pedido.'); return; }
    if (personalized && !noticeAccepted) { setError('Marque a caixa sobre produtos personalizados para salvar o pedido.'); return; }
    busyRef.current = true; setBusy(true); setError('');
    try {
      const result = await submitOrder({
        items, phone: form.phone, notes: form.notes.trim(),
        shipping: shipping ? {code: shipping.code, priceCents: shipping.priceCents} : undefined,
        delivery: {name: form.name.trim(), cep: onlyDigits(form.cep), address: form.address.trim(), number: form.number.trim(), complement: form.complement.trim(), district: form.district.trim(), city: form.city.trim(), state: form.state, notes: form.notes.trim()},
        noticeAccepted, layoutApproved: approved, onProgress: setProgress, onOrderId: setOrderId,
      });
      setOrderId(result.orderId); setSaved(true); setProgress(''); setStep('pagamento');
      window.scrollTo({top: 0, behavior: 'smooth'});
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível salvar o pedido. Seus álbuns continuam salvos neste navegador.');
      setProgress('');
    } finally { busyRef.current = false; setBusy(false); }
  }

  // Paga aqui mesmo, pela Cielo, quando o frete já está fechado (sem frete, a equipe confirma o valor antes).
  const payOnline = Boolean(online && shipping);
  const shortId = orderId.slice(0, 8).toUpperCase();

  if (!ready) return <p role="status">Carregando…</p>;

  if (!items.length && !saved) return <div className="zg-empty-collection zg-cart-empty"><Package size={34} strokeWidth={1}/><h2>Seu carrinho está vazio.</h2><p>Escolha um produto para seguir com o pedido.</p><Link className="button zg-button" href="/albuns">Explorar álbuns <ArrowRight size={16}/></Link></div>;

  return <div className="zg-pay-layout">
    <div className="zg-pay-main">
      <ol className={'zg-pay-steps' + (saved ? ' is-linked' : '')} aria-label="Etapas do pedido">
        {STEPS.map(([id, label, Icon], i) => <li key={id} style={{['--i' as string]: String(i)}}>
          <button type="button" className={'zg-pay-step zg-pay-step-' + id + (complete[id] ? ' is-done' : '')} aria-current={step === id ? 'step' : undefined} disabled={!canOpen(id) && step !== id} onClick={() => openStep(id)}>
            <span className="zg-pay-step-num" key={complete[id] ? 'ok' : 'n'}>{complete[id] ? <Check size={13} strokeWidth={3} aria-hidden="true"/> : i + 1}</span>
            <span className="zg-pay-step-icon" aria-hidden="true"><Icon size={17} strokeWidth={1.9}/></span>
            {label}{complete[id] && <span className="sr-only"> (concluída)</span>}
          </button>
        </li>)}
      </ol>

      {!enabled && <p className="zg-pay-alert" role="status"><CircleAlert size={16} aria-hidden="true"/>Os pedidos pelo site estarão disponíveis em breve. Seu carrinho e seus álbuns continuam salvos neste navegador.</p>}
      {unavailable && <p className="zg-pay-alert" role="alert"><CircleAlert size={16} aria-hidden="true"/>Seu carrinho tem um modelo ilustrativo ou sem preço publicado. Remova esse item no carrinho para finalizar.</p>}

      {step === 'entrega' && <section className="zg-pay-card" key="entrega">
        <h2><Truck size={19} aria-hidden="true"/>Para onde enviamos?</h2>
        {profile?.initial?.kind === 'F' && <p className="zg-pay-note"><ShieldCheck size={14} aria-hidden="true"/>Preenchemos com o endereço do seu cadastro. Se for entregar em outro lugar, é só alterar.</p>}
        <div className="zg-pay-fields">
          <label className="wide zg-pay-cep">CEP<input id="pay-cep" value={form.cep} inputMode="numeric" onChange={e => set('cep')(formatCep(e.target.value))} onBlur={touch('cep')} {...invalid('cep')} placeholder="00000-000" autoComplete="postal-code"/>{errorText('cep')}
            {!fieldError('cep') && <small className={'zg-pay-cep-status is-' + cepLookup.state} role="status" aria-live="polite">
              {cepLookup.state === 'loading' ? <><LoaderCircle size={12} aria-hidden="true"/>Buscando o endereço…</>
                : cepLookup.state === 'ok' && cepLookup.address ? <><MapPin size={12} aria-hidden="true"/>{[cepLookup.address.district, cepLookup.address.city + ' · ' + cepLookup.address.state].filter(Boolean).join(', ')}</>
                : cepLookup.state === 'not_found' ? <><CircleAlert size={12} aria-hidden="true"/>Não achamos este CEP. Confira os números ou preencha o endereço abaixo.</>
                : <a href="https://buscacepinter.correios.com.br/app/endereco/index.php" target="_blank" rel="noreferrer">Não sei meu CEP <ArrowUpRight size={11} aria-hidden="true"/></a>}
            </small>}
          </label>
          <label>Nome de quem recebe<input id="pay-name" value={form.name} onChange={e => set('name')(e.target.value)} onBlur={touch('name')} {...invalid('name')} placeholder="Quem vai receber" autoComplete="name" maxLength={100}/>{errorText('name')}</label>
          <label>Telefone / WhatsApp<input id="pay-phone" value={form.phone} inputMode="tel" onChange={e => set('phone')(formatPhone(e.target.value))} onBlur={touch('phone')} {...invalid('phone')} placeholder="(00) 00000-0000" autoComplete="tel"/>{errorText('phone')}</label>
          <label className="wide">Endereço<input id="pay-address" value={form.address} onChange={e => set('address')(e.target.value)} onBlur={touch('address')} {...invalid('address')} placeholder="Rua, avenida…" autoComplete="address-line1" maxLength={160}/>{errorText('address')}</label>
          <label>Número<input id="pay-number" value={form.number} onChange={e => set('number')(e.target.value)} onBlur={touch('number')} {...invalid('number')} placeholder="Ex.: 120 ou s/n" maxLength={20}/>{errorText('number')}</label>
          <label>Complemento <small>(opcional)</small><input id="pay-complement" value={form.complement} onChange={e => set('complement')(e.target.value)} placeholder="Apto, bloco…" autoComplete="address-line2" maxLength={80}/></label>
          <label>Bairro<input id="pay-district" value={form.district} onChange={e => set('district')(e.target.value)} onBlur={touch('district')} {...invalid('district')} maxLength={80}/>{errorText('district')}</label>
          <label>Cidade<input id="pay-city" value={form.city} onChange={e => set('city')(e.target.value)} onBlur={touch('city')} {...invalid('city')} placeholder="Cidade" autoComplete="address-level2" maxLength={80}/>{errorText('city')}</label>
          <label>Estado<select id="pay-state" value={form.state} onChange={e => set('state')(e.target.value)} onBlur={touch('state')} {...invalid('state')} autoComplete="address-level1"><option value="">Selecione</option>{UF_LIST.map(uf => <option key={uf} value={uf}>{uf}</option>)}</select>{errorText('state')}</label>
          <label className="wide">Observações <small>(opcional)</small><textarea rows={2} value={form.notes} maxLength={300} onChange={e => set('notes')(e.target.value)} placeholder="Ponto de referência, horário para entrega…"/></label>
        </div>
        {quote.state !== 'idle' && <div className="zg-pay-shipping">
          <h3><Truck size={16} aria-hidden="true"/>Frete e prazo <small>pedindo hoje, {shortDate(today)}</small></h3>
          {quote.state === 'loading' && <p className="zg-pay-progress" role="status"><LoaderCircle size={16} aria-hidden="true"/>Calculando o frete…</p>}
          {quote.state === 'ok' && <div className="zg-pay-methods" role="radiogroup" aria-label="Opções de frete">
            {quote.options.map((option, i) => <button key={option.code} type="button" role="radio" aria-checked={shippingCode === option.code} style={{['--i' as string]: String(i)}} className={'zg-pay-method' + (shippingCode === option.code ? ' is-active' : '')} onClick={() => { setShippingCode(option.code); setError(''); }}>
              <ShippingIcon option={option}/>
              <span className="zg-pay-method-copy"><ShippingName option={option}/>
                <span className="zg-pay-ship-when">{(() => { const when = arrivalDate(option, today); return isPickup(option)
                  ? <>Pronto para retirar a partir de <b>{shortDate(when as Date)}</b></>
                  : when ? <>Chega até <b>{shortDate(when)}</b></> : <>Prazo informado na confirmação</>; })()}</span>
                <small>{isPickup(option) ? 'Sem custo · avisamos no WhatsApp quando estiver pronto' : option.days ? `${option.days} ${option.days === 1 ? 'dia útil' : 'dias úteis'} de transporte + ${PRODUCTION_DAYS} de produção` : `${PRODUCTION_DAYS} dias úteis de produção + transporte`}</small>
                {(option.code === cheapest || option.code === fastest) && <span className="zg-pay-ship-tags">{option.code === cheapest && <em className="is-cheap">Mais barato</em>}{option.code === fastest && <em className="is-fast">Mais rápido</em>}</span>}
              </span>
              <strong className="zg-pay-ship-price">{isPickup(option) ? 'Grátis' : money(option.priceCents)}</strong>
              <span className="zg-pay-radio" aria-hidden="true"/>
            </button>)}
          </div>}
          {shipping && <ol className="zg-pay-timeline" aria-label="Previsão do pedido">
            <li className="is-now"><Check size={13} strokeWidth={3} aria-hidden="true"/><span>Pedido hoje<b>{shortDate(today)}</b></span></li>
            <li><Factory size={13} aria-hidden="true"/><span>Produção até<b>{shortDate(productionEnd)}</b></span></li>
            <li className="is-end">{isPickup(shipping) ? <MapPin size={13} aria-hidden="true"/> : <PackageCheck size={13} aria-hidden="true"/>}<span>{isPickup(shipping) ? 'Retirada a partir de' : 'Chega até'}<b>{arrival ? shortDate(arrival) : 'a confirmar'}</b></span></li>
          </ol>}
          {(quote.state === 'none' || quote.state === 'error') && <p className="zg-pay-note" role="status"><CircleAlert size={14} aria-hidden="true"/><span>{quote.message}{quote.state === 'error' && <> <button type="button" className="zg-pay-retry" onClick={() => setQuoteTry(t => t + 1)}>Tentar de novo</button></>}</span></p>}
        </div>}
        <label className="zg-pay-approve"><input type="checkbox" checked={approved} disabled={busy} onChange={e => setApproved(e.target.checked)}/><span>Revisei capas, páginas e enquadramentos e autorizo o envio desta versão para a Zangraf.</span></label>
        {personalized && <PersonalizedNotice checked={noticeAccepted} disabled={busy} onChange={setNoticeAccepted}/>}
        <p className="zg-pay-note"><CalendarClock size={14} aria-hidden="true"/><span>Ao seguir, o pedido fica <strong>salvo em Meus pedidos</strong> e você paga na próxima etapa. Se não for pago em {UNPAID_DAYS} dias, ele é cancelado.</span></p>
        {progress && <p className="zg-pay-progress" role="status" aria-live="polite"><LoaderCircle size={16} aria-hidden="true"/>{progress}{busy && <small className="zg-pay-keep">Mantenha esta tela aberta até terminar.</small>}</p>}
        {error && <p className="zg-config-error" role="alert">{error}</p>}
        {!deliveryReady && <p className="zg-pay-missing" role="status" aria-live="polite">{triedNext ? `Falta${missing === 1 ? '' : 'm'} ${missing} ${missing === 1 ? 'campo' : 'campos'} para seguir. Confira os destaques acima.` : 'Preencha os dados de entrega para seguir para o pagamento.'}</p>}
        {orderId && !saved && !busy && <p className="zg-pay-note">Pedido #{shortId} em andamento. Se o envio foi interrompido, clique de novo para retomar.</p>}
        <div className="zg-pay-actions">
          <Link className="back" href="/carrinho"><ArrowLeft size={15}/> Voltar ao carrinho</Link>
          <button type="button" className="button zg-button" disabled={busy || !enabled || unavailable} aria-disabled={!deliveryDone || !confirmDone} onClick={() => void saveOrder()}>{busy ? 'Salvando o pedido…' : 'Salvar pedido e pagar'} <ArrowRight size={16}/></button>
        </div>
      </section>}

      {step === 'pagamento' && saved && <div className="zg-pay-embed" key="pagamento">
        {!paid && <p className="zg-pay-saved" role="status"><Check size={15} strokeWidth={3} aria-hidden="true"/><span>Pedido <strong>#{shortId}</strong> salvo em <Link href="/minha-conta/pedidos">Meus pedidos</Link>. Pague em até {UNPAID_DAYS} dias; depois disso ele é cancelado.</span></p>}
        {payOnline
          ? <div className="cz"><CieloPayment orderId={orderId} shortId={shortId} totalLabel={money(total)} initialMethod="pix" onPaid={() => setPaid(true)}/></div>
          : <section className="zg-pay-card">
            <h2><ShieldCheck size={19} aria-hidden="true"/>Pagamento</h2>
            <p>{shipping ? 'O pagamento pelo site ainda não está disponível.' : 'O frete deste pedido vai ser confirmado pela equipe.'} Enviamos as instruções de pagamento no WhatsApp {form.phone}. A produção leva até {PRODUCTION_DAYS} dias úteis depois do pagamento confirmado.</p>
            <div className="zg-pay-actions"><Link className="back" href="/albuns"><ArrowLeft size={15}/> Voltar à loja</Link><Link className="button zg-button" href="/minha-conta/pedidos">Acompanhar meus pedidos <ArrowUpRight size={16}/></Link></div>
          </section>}
      </div>}
    </div>

    <aside className="zg-order-summary zg-pay-summary">
      <h2>Seu pedido.</h2>
      <ul className="zg-pay-items">
        {entries.map(({item, product}, i) => {
          const unit = product ? productPrice(product, item.configuration) : null;
          return <li key={item.id} style={{['--i' as string]: String(i)}}><span className="zg-pay-thumb">{product && <ProductVisual product={product}/>}</span><span className="zg-pay-item-copy"><strong>{product?.name || 'Produto indisponível'}</strong><small>{item.quantity} un · {unit !== null ? money(unit * item.quantity) : 'Sob consulta'}</small></span></li>;
        })}
      </ul>
      <dl>
        <div><dt>Produtos</dt><dd>{quantity} {quantity === 1 ? 'unidade' : 'unidades'}</dd></div>
        <div><dt>Subtotal</dt><dd>{unavailable ? 'Sob consulta' : money(subtotal)}</dd></div>
        <div><dt>Produção</dt><dd>Até {PRODUCTION_DAYS} dias úteis</dd></div>
        <div><dt>Frete</dt><dd>{quote.state === 'loading' ? 'Calculando…' : shipping ? (isPickup(shipping) ? 'Grátis' : money(shipping.priceCents)) : 'A confirmar'}</dd></div>
        {shipping && <div className="zg-pay-sum-arrival"><dt>{isPickup(shipping) ? 'Retirada' : 'Chega até'}</dt><dd>{arrival ? shortDate(arrival) : 'A confirmar'}</dd></div>}
      </dl>
      <div className="zg-cart-total"><span>{shipping ? 'Total' : 'Total estimado'}</span><strong>{unavailable ? 'Sob consulta' : money(total)}</strong></div>
      <CameraArt/>
    </aside>
  </div>;
}
