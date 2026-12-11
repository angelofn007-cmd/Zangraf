'use client';
import {useEffect, useMemo, useRef, useState} from 'react';
import Link from 'next/link';
import {ArrowLeft, ArrowRight, ArrowUpRight, Banknote, Check, CheckCircle2, CreditCard, Landmark, Lock, QrCode, Truck, ShieldCheck, Package, CircleAlert, Clock, LoaderCircle} from 'lucide-react';
import {readCart, type CartItem} from '@/lib/cart';
import {productPrice} from '@/lib/pricing';
import {isPersonalizable, products} from '@/lib/products';
import {ProductVisual} from './product-card';
import {CameraArt} from './camera-art';
import {submitOrder, type PaymentMethod} from './order-submit';
import {UF_LIST, isValidUf} from '@/lib/customer-document';
import {PersonalizedNotice} from './personalized-notice';
import {deliveryTimeLabel, isPickup, PRODUCTION_DAYS, type ShippingOption} from '@/lib/shipping';
import {ShippingIcon, ShippingName} from './shipping-icons';
import './checkout-fields.css';

/** Endereço do cadastro completo, usado para já preencher a entrega (continua editável). */
export type CheckoutPrefill = {name: string; phone: string; cep: string; address: string; number: string; complement: string; district: string; city: string; state: string};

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

type Method = {id: PaymentMethod; label: string; icon: typeof QrCode; hint: string};
/** Sem a Cielo configurada, a equipe envia o pagamento pelo WhatsApp. */
const METHODS: Method[] = [
  {id: 'pix', label: 'Pix', icon: QrCode, hint: 'Enviamos a chave Pix assim que o pedido for conferido.'},
  {id: 'card', label: 'Cartão de crédito', icon: CreditCard, hint: 'Enviamos o link de pagamento seguro, em até 5× sem juros.'},
];
/** Com a Cielo: o cliente paga no próprio site logo depois de enviar o pedido. */
const ONLINE_METHODS: Method[] = [
  {id: 'pix', label: 'Pix', icon: QrCode, hint: 'QR Code na próxima tela, aprovação na hora.'},
  {id: 'card', label: 'Cartão de crédito', icon: CreditCard, hint: 'Em até 5× sem juros, aqui no site.'},
  {id: 'debit', label: 'Cartão de débito', icon: Landmark, hint: 'Aqui no site, com a confirmação do seu banco.'},
];
const PAY_PARAM: Record<PaymentMethod, string> = {pix: 'pix', card: 'credito', debit: 'debito'};

/** Pagamento pelo site (Cielo): null quando desligado. */
export type OnlinePayment = {card: boolean; debit: boolean} | null;

/** Cotação do frete na entrega. 'none': sem opções (a equipe combina); 'error': falhou, pode tentar de novo. */
type Quote = {state: 'idle' | 'loading' | 'ok' | 'none' | 'error'; options: ShippingOption[]; message?: string};

export function Checkout({enabled, prefill, online = null}: {enabled: boolean; prefill?: CheckoutPrefill; online?: OnlinePayment}) {
  // Só Pix pelo site (sem as chaves do cartão): o cartão continua com o link enviado pela equipe.
  const methods = !online ? METHODS : online.card ? ONLINE_METHODS.filter(m => m.id !== 'debit' || online.debit) : [ONLINE_METHODS[0], METHODS[1]];
  const [items, setItems] = useState<CartItem[]>([]);
  const [ready, setReady] = useState(false);
  const [step, setStep] = useState<'entrega' | 'pagamento'>('entrega');
  const [method, setMethod] = useState<PaymentMethod>('pix');
  const [form, setForm] = useState(() => ({
    name: prefill?.name ?? '', phone: prefill ? formatPhone(prefill.phone) : '', cep: prefill ? formatCep(prefill.cep) : '',
    address: prefill?.address ?? '', number: prefill?.number ?? '', complement: prefill?.complement ?? '', district: prefill?.district ?? '',
    city: prefill?.city ?? '', state: prefill?.state ?? '', notes: '',
  }));
  const [touched, setTouched] = useState<Partial<Record<keyof typeof form, boolean>>>({});
  const [triedNext, setTriedNext] = useState(false);
  const [approved, setApproved] = useState(false);
  const [noticeAccepted, setNoticeAccepted] = useState(false);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [progress, setProgress] = useState('');
  const [error, setError] = useState('');
  const [orderId, setOrderId] = useState('');
  const [done, setDone] = useState(false);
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
  const shipping = quote.state === 'ok' ? quote.options.find(option => option.code === shippingCode) : undefined;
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
  // Cada etapa pode ser aberta a qualquer hora; o pedido só fecha com as duas concluídas.
  const deliveryDone = deliveryReady && quote.state !== 'loading' && !(quote.state === 'ok' && !shipping);
  const paymentDone = approved && (!personalized || noticeAccepted);
  const openStep = (next: 'entrega' | 'pagamento') => {
    if (busy || next === step) return;
    setError('');
    if (next === 'entrega') setQuoteTry(t => t + 1);
    setStep(next);
  };
  const reviewDelivery = () => { setTriedNext(true); openStep('entrega'); };
  function goToPayment() {
    if (!deliveryReady) {
      setTriedNext(true);
      document.getElementById('pay-' + Object.keys(deliveryErrors)[0])?.focus();
      return;
    }
    if (quote.state === 'loading') { setError('Aguarde o cálculo do frete.'); return; }
    if (quote.state === 'ok' && !shipping) { setError('Escolha uma opção de frete.'); return; }
    setError(''); setStep('pagamento');
  }

  async function finish() {
    if (busyRef.current) return;
    if (!deliveryDone) { reviewDelivery(); return; }
    if (!approved) { setError('Confirme que revisou os álbuns e os dados do pedido.'); return; }
    if (personalized && !noticeAccepted) { setError('Marque a caixa sobre produtos personalizados para finalizar o pedido.'); return; }
    busyRef.current = true; setBusy(true); setError('');
    try {
      const result = await submitOrder({
        items, phone: form.phone, notes: form.notes.trim(), paymentMethod: method,
        shipping: shipping ? {code: shipping.code, priceCents: shipping.priceCents} : undefined,
        delivery: {name: form.name.trim(), cep: onlyDigits(form.cep), address: form.address.trim(), number: form.number.trim(), complement: form.complement.trim(), district: form.district.trim(), city: form.city.trim(), state: form.state, notes: form.notes.trim()},
        noticeAccepted, layoutApproved: approved, approvedWarnings: warnings, onProgress: setProgress, onOrderId: setOrderId,
      });
      if (result.status === 'warnings') {
        setWarnings(result.warnings); setApproved(false); setProgress('');
        setError('Encontramos alguns pontos nos álbuns. Confira abaixo e confirme de novo para enviar.');
        return;
      }
      setOrderId(result.orderId); setDone(true); setProgress('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível enviar. Seus álbuns continuam salvos neste navegador.');
      setProgress('');
    } finally { busyRef.current = false; setBusy(false); }
  }

  // Paga na tela seguinte, pela Cielo: o Pix sempre; o cartão só com as chaves do cartão configuradas.
  const payOnline = Boolean(online && shipping && (method === 'pix' || online.card));

  if (!ready) return <p role="status">Carregando…</p>;

  if (done) return <div className="zg-pay-done">
    <span className="zg-pay-done-icon"><CheckCircle2 size={40} strokeWidth={1.5}/></span>
    <h2>Pedido recebido!</h2>
    {payOnline
      ? <p>Referência <strong>#{orderId.slice(0, 8)}</strong>. Agora é só pagar: assim que o pagamento for confirmado, os álbuns seguem para a produção, que leva até {PRODUCTION_DAYS} dias úteis.</p>
      : <p>Referência <strong>#{orderId.slice(0, 8)}</strong>. Vamos conferir os álbuns{shipping ? '' : ', confirmar o frete'} e enviar as instruções de pagamento por <strong>{methods.find(m => m.id === method)?.label}</strong> no WhatsApp {form.phone}. A produção leva até {PRODUCTION_DAYS} dias úteis depois do pagamento confirmado.</p>}
    <div className="zg-pay-done-total"><span>{shipping ? 'Total com frete' : 'Total dos produtos'}</span><strong>{money(total)}</strong></div>
    {payOnline
      ? <Link className="button zg-button" href={`/minha-conta/pedidos/${orderId}/pagar?forma=${PAY_PARAM[method]}`}><Lock size={16}/> Pagar agora</Link>
      : <Link className="button zg-button" href="/minha-conta/pedidos">Acompanhar meus pedidos <ArrowUpRight size={16}/></Link>}
    {payOnline && <Link className="zg-quiet-link" href="/minha-conta/pedidos">Pagar depois em Meus pedidos <ArrowUpRight size={14}/></Link>}
    <Link className="zg-quiet-link" href="/albuns">Voltar à loja <ArrowUpRight size={14}/></Link>
  </div>;

  if (!items.length) return <div className="zg-empty-collection zg-cart-empty"><Package size={34} strokeWidth={1}/><h2>Seu carrinho está vazio.</h2><p>Escolha um produto para seguir com o pedido.</p><Link className="button zg-button" href="/albuns">Explorar álbuns <ArrowRight size={16}/></Link></div>;

  return <div className="zg-pay-layout">
    <div className="zg-pay-main">
      <ol className={'zg-pay-steps' + (deliveryDone ? ' is-linked' : '')} aria-label="Etapas do pedido">
        {([['entrega', 'Entrega', Truck, deliveryDone], ['pagamento', 'Pagamento', Banknote, paymentDone]] as const).map(([id, label, Icon, complete], i) => <li key={id} style={{['--i' as string]: String(i)}}>
          <button type="button" className={'zg-pay-step zg-pay-step-' + id + (complete ? ' is-done' : '')} aria-current={step === id ? 'step' : undefined} disabled={busy} onClick={() => openStep(id)}>
            <span className="zg-pay-step-num" key={complete ? 'ok' : 'n'}>{complete ? <Check size={13} strokeWidth={3} aria-hidden="true"/> : i + 1}</span>
            <span className="zg-pay-step-icon" aria-hidden="true"><Icon size={17} strokeWidth={1.9}/></span>
            {label}{complete && <span className="sr-only"> (concluída)</span>}
          </button>
        </li>)}
      </ol>

      {!enabled && <p className="zg-pay-alert" role="status"><CircleAlert size={16} aria-hidden="true"/>Os pedidos pelo site estarão disponíveis em breve. Seu carrinho e seus álbuns continuam salvos neste navegador.</p>}
      {unavailable && <p className="zg-pay-alert" role="alert"><CircleAlert size={16} aria-hidden="true"/>Seu carrinho tem um modelo ilustrativo ou sem preço publicado. Remova esse item no carrinho para finalizar.</p>}

      {step === 'entrega' && <section className="zg-pay-card" key="entrega">
        <h2><Truck size={19} aria-hidden="true"/>Para onde enviamos?</h2>
        {prefill && <p className="zg-pay-note"><ShieldCheck size={14} aria-hidden="true"/>Preenchemos com o endereço do seu cadastro. Se for entregar em outro lugar, é só alterar.</p>}
        <div className="zg-pay-fields">
          <label className="wide">Nome completo<input id="pay-name" value={form.name} onChange={e => set('name')(e.target.value)} onBlur={touch('name')} {...invalid('name')} placeholder="Quem vai receber" autoComplete="name" maxLength={100}/>{errorText('name')}</label>
          <label>Telefone / WhatsApp<input id="pay-phone" value={form.phone} inputMode="tel" onChange={e => set('phone')(formatPhone(e.target.value))} onBlur={touch('phone')} {...invalid('phone')} placeholder="(00) 00000-0000" autoComplete="tel"/>{errorText('phone')}</label>
          <label>CEP<input id="pay-cep" value={form.cep} inputMode="numeric" onChange={e => set('cep')(formatCep(e.target.value))} onBlur={touch('cep')} {...invalid('cep')} placeholder="00000-000" autoComplete="postal-code"/>{errorText('cep')}</label>
          <label className="wide">Endereço<input id="pay-address" value={form.address} onChange={e => set('address')(e.target.value)} onBlur={touch('address')} {...invalid('address')} placeholder="Rua, avenida…" autoComplete="address-line1" maxLength={160}/>{errorText('address')}</label>
          <label>Número<input id="pay-number" value={form.number} onChange={e => set('number')(e.target.value)} onBlur={touch('number')} {...invalid('number')} placeholder="Ex.: 120 ou s/n" maxLength={20}/>{errorText('number')}</label>
          <label>Complemento <small>(opcional)</small><input id="pay-complement" value={form.complement} onChange={e => set('complement')(e.target.value)} placeholder="Apto, bloco…" autoComplete="address-line2" maxLength={80}/></label>
          <label>Bairro<input id="pay-district" value={form.district} onChange={e => set('district')(e.target.value)} onBlur={touch('district')} {...invalid('district')} maxLength={80}/>{errorText('district')}</label>
          <label>Cidade<input id="pay-city" value={form.city} onChange={e => set('city')(e.target.value)} onBlur={touch('city')} {...invalid('city')} placeholder="Cidade" autoComplete="address-level2" maxLength={80}/>{errorText('city')}</label>
          <label>Estado<select id="pay-state" value={form.state} onChange={e => set('state')(e.target.value)} onBlur={touch('state')} {...invalid('state')} autoComplete="address-level1"><option value="">Selecione</option>{UF_LIST.map(uf => <option key={uf} value={uf}>{uf}</option>)}</select>{errorText('state')}</label>
          <label className="wide">Observações <small>(opcional)</small><textarea rows={2} value={form.notes} maxLength={300} onChange={e => set('notes')(e.target.value)} placeholder="Ponto de referência, horário para entrega…"/></label>
        </div>
        <p className="zg-pay-note zg-pay-production"><Clock size={14} aria-hidden="true"/><span>A produção da Zangraf leva até <strong>{PRODUCTION_DAYS} dias úteis</strong>. O prazo do frete começa a contar quando o pedido fica pronto.</span></p>
        {quote.state !== 'idle' && <div className="zg-pay-shipping">
          <h3><Truck size={16} aria-hidden="true"/>Frete</h3>
          {quote.state === 'loading' && <p className="zg-pay-progress" role="status"><LoaderCircle size={16} aria-hidden="true"/>Calculando o frete…</p>}
          {quote.state === 'ok' && <div className="zg-pay-methods" role="radiogroup" aria-label="Opções de frete">
            {quote.options.map((option, i) => <button key={option.code} type="button" role="radio" aria-checked={shippingCode === option.code} style={{['--i' as string]: String(i)}} className={'zg-pay-method' + (shippingCode === option.code ? ' is-active' : '')} onClick={() => { setShippingCode(option.code); setError(''); }}>
              <ShippingIcon option={option}/>
              <span className="zg-pay-method-copy"><ShippingName option={option}/><small>{isPickup(option) ? `Pronto em até ${PRODUCTION_DAYS} dias úteis · avisamos quando estiver pronto` : `${deliveryTimeLabel(option.days)} após a produção`}</small></span>
              <strong className="zg-pay-ship-price">{isPickup(option) ? 'Grátis' : money(option.priceCents)}</strong>
              <span className="zg-pay-radio" aria-hidden="true"/>
            </button>)}
          </div>}
          {(quote.state === 'none' || quote.state === 'error') && <p className="zg-pay-note" role="status"><CircleAlert size={14} aria-hidden="true"/><span>{quote.message}{quote.state === 'error' && <> <button type="button" className="zg-pay-retry" onClick={() => setQuoteTry(t => t + 1)}>Tentar de novo</button></>}</span></p>}
        </div>}
        {error && <p className="zg-config-error" role="alert">{error}</p>}
        {!deliveryReady && <p className="zg-pay-missing" role="status" aria-live="polite">{triedNext ? `Falta${missing === 1 ? '' : 'm'} ${missing} ${missing === 1 ? 'campo' : 'campos'} para seguir. Confira os destaques acima.` : 'Preencha os dados de entrega para seguir para o pagamento.'}</p>}
        <div className="zg-pay-actions">
          <Link className="back" href="/carrinho"><ArrowLeft size={15}/> Voltar ao carrinho</Link>
          <button type="button" className="button zg-button" aria-disabled={!deliveryReady || quote.state === 'loading'} onClick={goToPayment}>Ir para o pagamento <ArrowRight size={16}/></button>
        </div>
      </section>}

      {step === 'pagamento' && <section className="zg-pay-card" key="pagamento">
        <h2><ShieldCheck size={19} aria-hidden="true"/>Como você prefere pagar?</h2>
        <fieldset className="zg-pay-methods" disabled={busy} role="radiogroup" aria-label="Forma de pagamento">
          {methods.map((m, i) => <button key={m.id} type="button" role="radio" aria-checked={method === m.id} style={{['--i' as string]: String(i)}} className={'zg-pay-method' + (method === m.id ? ' is-active' : '')} onClick={() => setMethod(m.id)}>
            <span className="zg-pay-method-icon"><m.icon size={20} aria-hidden="true"/></span>
            <span className="zg-pay-method-copy"><strong>{m.label}</strong><small>{m.hint}</small></span>
            <span className="zg-pay-radio" aria-hidden="true"/>
          </button>)}
        </fieldset>
        <p className="zg-pay-note"><ShieldCheck size={14} aria-hidden="true"/>{payOnline
          ? 'Depois de enviar o pedido, você paga na próxima tela, com segurança pela Cielo. A produção começa assim que o pagamento é confirmado.'
          : <>Nada é cobrado agora. A equipe confere os álbuns{shipping ? '' : ', confirma o frete'} e envia o pagamento no seu WhatsApp. A produção começa depois do pagamento confirmado.</>}</p>
        {!!warnings.length && <div className="zg-pay-warnings" role="alert"><strong><CircleAlert size={16} aria-hidden="true"/>Confira antes de enviar</strong><ul>{warnings.map((warning, i) => <li key={i}>{warning}</li>)}</ul></div>}
        <label className="zg-pay-approve"><input type="checkbox" checked={approved} disabled={busy} onChange={e => setApproved(e.target.checked)}/><span>Revisei capas, páginas e enquadramentos e autorizo o envio desta versão para a Zangraf.</span></label>
        {personalized && <PersonalizedNotice checked={noticeAccepted} disabled={busy} onChange={setNoticeAccepted}/>}
        {progress && <p className="zg-pay-progress" role="status" aria-live="polite"><LoaderCircle size={16} aria-hidden="true"/>{progress}{busy && <small className="zg-pay-keep">Mantenha esta tela aberta até terminar.</small>}</p>}
        {error && <p className="zg-config-error" role="alert">{error}</p>}
        {!deliveryDone && <p className="zg-pay-pending" role="status"><Truck size={15} aria-hidden="true"/><span>Falta concluir a entrega para finalizar o pedido. <button type="button" onClick={reviewDelivery}>Completar a entrega</button></span></p>}
        {orderId && !done && !busy && <p className="zg-pay-note">Pedido #{orderId.slice(0, 8)} em andamento. Se o envio foi interrompido, clique em Finalizar pedido de novo para retomar.</p>}
        <div className="zg-pay-actions">
          <button type="button" className="back" disabled={busy} onClick={() => { setError(''); setStep('entrega'); setQuoteTry(t => t + 1); }}><ArrowLeft size={15}/> Voltar</button>
          <button type="button" className="button zg-button" disabled={busy || !enabled || unavailable || !deliveryDone || !paymentDone} onClick={() => void finish()}>{busy ? 'Enviando…' : 'Finalizar pedido'} <ArrowRight size={16}/></button>
        </div>
      </section>}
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
        <div><dt>Frete</dt><dd>{quote.state === 'loading' ? 'Calculando…' : shipping ? money(shipping.priceCents) : 'A confirmar'}</dd></div>
      </dl>
      <div className="zg-cart-total"><span>{shipping ? 'Total' : 'Total estimado'}</span><strong>{unavailable ? 'Sob consulta' : money(total)}</strong></div>
      <CameraArt/>
    </aside>
  </div>;
}
