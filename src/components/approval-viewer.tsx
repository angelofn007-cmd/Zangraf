'use client';
import {useCallback, useEffect, useMemo, useRef, useState, type CSSProperties} from 'react';
import {ArrowLeftRight, Check, ChevronLeft, ChevronRight, Heart, ImageOff, LayoutGrid, MessageSquare, Move, PencilLine, RefreshCw, Send, Trash2, X, ZoomIn, ZoomOut, type LucideIcon} from 'lucide-react';
import {MAX_COMMENT_LENGTH, MAX_NAME_LENGTH, PAGE_REQUEST_ACTIONS, REQUEST_ACTIONS, canEditNotes, countRequests, groupRequests, parseComment, type PublicApproval} from '@/lib/approval';
import {ApprovalBook, PhotoNumbers} from './approval-book';

const NAME_KEY = 'zangraf-aprovacao-nome';
const dayFormat = new Intl.DateTimeFormat('pt-BR', {day: '2-digit', month: 'short', timeZone: 'America/Sao_Paulo'});
const ICONS: Record<string, LucideIcon> = {
  'Trocar esta foto': RefreshCw, 'Aumentar': ZoomIn, 'Diminuir': ZoomOut, 'Tirar esta foto': ImageOff, 'Mudar de lugar': Move,
  'Trocar o layout': LayoutGrid, 'Mudar a ordem': ArrowLeftRight, 'Tirar esta lâmina': Trash2, 'Outro': MessageSquare,
};
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Pedido em montagem: a foto (0 = a lâmina toda), o que fazer e um detalhe opcional. */
type Draft = {photo: number; action: string; detail: string};
type Mode = 'view' | 'pick' | 'form';

/** Página que o cliente do fotógrafo abre pelo link: folheia, marca o que quer mudar e decide. */
export function ApprovalViewer({token, initial}: {token: string; initial: PublicApproval}) {
  const [approval, setApproval] = useState(initial);
  const [position, setPosition] = useState(0);
  const [visited, setVisited] = useState(() => new Set([0]));
  const [mode, setMode] = useState<Mode>('view');
  const [draft, setDraft] = useState<Draft | null>(null);
  const [name, setName] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [toast, setToast] = useState<{text: string; key: number} | null>(null);
  const [burst, setBurst] = useState(0);
  const [finish, setFinish] = useState<null | 'approve' | 'submit'>(null);
  const [result, setResult] = useState<null | 'approved' | 'changes'>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const detail = useRef<HTMLTextAreaElement>(null);
  const touch = useRef<number | null>(null);

  const page = approval.pages[position];
  const total = approval.pages.length;
  const uploading = approval.status === 'uploading';
  const editable = canEditNotes(approval.status);
  const current = useMemo(() => approval.comments.filter(c => c.version === approval.version), [approval]);
  const groups = useMemo(() => groupRequests(approval), [approval]);
  const changes = countRequests(groups);
  const likeOf = (index: number) => current.find(c => c.page === index && parseComment(c.body).like);
  const pageGroup = groups.find(g => g.position === position);
  const marked = new Set((pageGroup?.items || []).map(i => i.photo).filter((n): n is number => !!n));
  const photos = page?.photos || [];
  const liked = page ? !!likeOf(page.index) : false;
  // Depois de enviar os ajustes, só os pedidos novos pedem um novo envio.
  const decidedAt = approval.approvedAt ? Date.parse(approval.approvedAt) : 0;
  const fresh = approval.status === 'changes' ? groups.flatMap(g => g.items).filter(i => Date.parse(i.createdAt) > decidedAt).length : changes;

  useEffect(() => { try { setName(localStorage.getItem(NAME_KEY) || ''); } catch { /* opcional */ } }, []);

  // Versão chegando: a página consulta sozinha e abre o álbum quando ele estiver pronto.
  useEffect(() => {
    if (!uploading) return;
    const timer = window.setInterval(async () => {
      const response = await fetch(`/api/aprovar/${token}`, {cache: 'no-store'}).catch(() => null);
      const data = response?.ok ? await response.json().catch(() => null) : null;
      if (data?.approval && data.approval.status !== 'uploading') { setApproval(data.approval); setPosition(0); setVisited(new Set([0])); }
    }, 10_000);
    return () => window.clearInterval(timer);
  }, [uploading, token]);

  const go = useCallback((next: number) => {
    if (next < 0 || next >= total) return;
    setPosition(next); setVisited(v => v.has(next) ? v : new Set(v).add(next));
    setMode('view'); setDraft(null); setError('');
  }, [total]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.target as HTMLElement)?.closest('input,textarea,dialog')) return;
      if (event.key === 'ArrowRight') go(position + 1);
      if (event.key === 'ArrowLeft') go(position - 1);
      if (event.key === 'Escape') { setMode('view'); setDraft(null); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [go, position]);
  // Centraliza a miniatura atual rolando só a faixa (scrollIntoView rolaria a página inteira).
  useEffect(() => {
    const thumb = document.querySelector<HTMLElement>(`[data-thumb="${position}"]`), strip = thumb?.parentElement;
    if (thumb && strip) strip.scrollTo({left: thumb.offsetLeft - strip.offsetLeft - strip.clientWidth / 2 + thumb.clientWidth / 2, behavior: 'smooth'});
  }, [position]);
  useEffect(() => { const el = dialog.current; if (!el) return; if (finish && !el.open) el.showModal(); else if (!finish && el.open) el.close(); }, [finish]);
  useEffect(() => { if (draft?.action === 'Outro') detail.current?.focus(); }, [draft?.action]);
  useEffect(() => { if (!toast) return; const t = window.setTimeout(() => setToast(null), 2200); return () => window.clearTimeout(t); }, [toast]);

  async function send(payload: Record<string, unknown>) {
    setSending(true); setError('');
    try {
      const response = await fetch(`/api/aprovar/${token}`, {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({...payload, name: name.trim()})});
      const data = await response.json().catch(() => ({}));
      if (!response.ok) { setError(data.message || 'Não foi possível enviar. Tente de novo.'); return false; }
      setApproval(data.approval); return true;
    } catch { setError('Sem conexão. Confira a internet e tente de novo.'); return false; }
    finally { setSending(false); }
  }

  async function toggleLike() {
    if (!page || sending) return;
    const found = likeOf(page.index);
    if (found) { await send({action: 'remove', comment: found.id}); return; }
    if (await send({action: 'comment', page: page.index, like: true, body: ''})) setBurst(b => b + 1);
  }
  function startChange() {
    setError('');
    // Lâmina sem fotos numeradas: o pedido já é sobre a lâmina toda.
    if (!photos.length) { setDraft({photo: 0, action: '', detail: ''}); setMode('form'); }
    else { setDraft(null); setMode('pick'); }
  }
  function pick(photo: number) { setDraft({photo, action: '', detail: ''}); setMode('form'); }
  async function saveRequest(event: React.FormEvent) {
    event.preventDefault();
    if (!page || !draft?.action) return;
    const extra = draft.detail.trim();
    if (draft.action === 'Outro' && !extra) { detail.current?.focus(); return; }
    const body = draft.action === 'Outro' ? extra : extra ? `${draft.action}: ${extra}` : draft.action;
    if (await send({action: 'comment', page: page.index, photo: draft.photo || undefined, body})) {
      setToast({text: draft.photo ? `Foto ${draft.photo} anotada` : 'Lâmina anotada', key: Date.now()});
      setDraft(null); setMode('view');
    }
  }
  async function decide(event: React.FormEvent) {
    event.preventDefault();
    if (!name.trim() || !finish) return;
    try { localStorage.setItem(NAME_KEY, name.trim()); } catch { /* opcional */ }
    const kind = finish;
    if (await send({action: kind, version: approval.version})) { setFinish(null); setResult(kind === 'approve' ? 'approved' : 'changes'); window.scrollTo({top: 0}); }
  }

  const image = useCallback((i: number) => `/api/aprovar/${token}/pagina/${i}?v=${approval.version}`, [token, approval.version]);
  const first = name.trim().split(/\s+/)[0];

  if (uploading) return <section className="ap ap-center" aria-label="Aprovação do álbum">
    <Brand/>
    <div className="ap-arriving" aria-hidden="true"><i/><i/><i/><b/></div>
    <h1 className="ap-big">Seu álbum está <em>chegando</em></h1>
    <p className="ap-soft">Esta página abre sozinha quando ele estiver pronto.</p>
  </section>;

  if (result) return <section className={'ap ap-center ap-result ' + result} aria-label="Pronto">
    <Brand/>
    {result === 'approved' ? <>
      <Confetti/>
      <svg className="ap-seal" viewBox="0 0 80 80" aria-hidden="true"><circle cx="40" cy="40" r="36"/><path d="M24 41l11 11 21-24"/></svg>
      <h1 className="ap-big">Álbum <em>aprovado</em></h1>
      <p className="ap-soft">{first ? `Obrigado, ${first}. ` : 'Obrigado. '}O fotógrafo já recebeu a sua aprovação.</p>
    </> : <>
      <div className="ap-plane" aria-hidden="true"><Send size={46} strokeWidth={1.6}/></div>
      <h1 className="ap-big">Ajustes <em>enviados</em></h1>
      <p className="ap-soft">O fotógrafo vai preparar uma nova versão. Quando ela estiver pronta, é só abrir este mesmo link.</p>
    </>}
    <button type="button" className="ap-btn ghost" onClick={() => setResult(null)}>Ver o álbum</button>
  </section>;

  const ratio = page ? (page.width || 2) / (page.height || 1) : 2;
  const actions = draft?.photo ? REQUEST_ACTIONS : PAGE_REQUEST_ACTIONS;

  return <section className="ap" aria-label="Aprovação do álbum">
    <header className="ap-top">
      <Brand/>
      <div className="ap-title"><small>Aprovação do álbum</small><h1>{approval.albumName}</h1></div>
      <span className="ap-counter" aria-label={`Lâmina ${position + 1} de ${total}`}><b key={position}>{position + 1}</b><i>/</i>{total}</span>
    </header>

    {approval.status === 'approved' && <p className="ap-ribbon ok"><Check size={16}/>Aprovado{approval.approvedBy && <> por <strong>{approval.approvedBy}</strong></>}{approval.approvedAt && <> em {dayFormat.format(new Date(approval.approvedAt))}</>}</p>}

    <main className="ap-main">
      <div className="ap-stage" onTouchStart={e => { touch.current = mode === 'view' ? e.touches[0].clientX : null; }}
        onTouchEnd={e => { if (touch.current === null) return; const dx = e.changedTouches[0].clientX - touch.current; touch.current = null; if (Math.abs(dx) > 50) go(position + (dx < 0 ? 1 : -1)); }}>
        <button type="button" className="ap-arrow prev" aria-label="Lâmina anterior" disabled={position === 0} onClick={() => go(position - 1)}><ChevronLeft size={26}/></button>
        <div className={'ap-book' + (mode === 'pick' ? ' is-picking' : '')} style={{'--ratio': ratio} as CSSProperties}>
          <ApprovalBook pages={approval.pages} position={position} image={image} overlay={<>
            <PhotoNumbers photos={mode === 'view' ? photos.filter(b => marked.has(b.n)) : photos} marked={marked} selected={draft?.photo || null}
              picking={mode === 'pick'} onPick={pick}/>
            {burst > 0 && liked && <span className="ap-burst" key={burst} aria-hidden="true"><Heart size={84} fill="currentColor"/>{[0, 1, 2, 3, 4].map(i => <Heart key={i} className="ap-mini" style={{'--i': i} as CSSProperties} size={18} fill="currentColor"/>)}</span>}
          </>}/>
        </div>
        <button type="button" className="ap-arrow next" aria-label="Próxima lâmina" disabled={position === total - 1} onClick={() => go(position + 1)}><ChevronRight size={26}/></button>
      </div>

      <p className="ap-label"><strong key={position}>{page?.label}</strong>{position === 0 && total > 1 && <span className="ap-swipe">Use as setas ou deslize para folhear</span>}</p>

      {editable && <div className="ap-dock" data-mode={mode}>
        {mode === 'view' && <div className="ap-react" key="view">
          <button type="button" className={'ap-pill love' + (liked ? ' on' : '')} aria-pressed={liked} disabled={sending} onClick={() => void toggleLike()}><Heart size={19} fill={liked ? 'currentColor' : 'none'}/>Amei</button>
          <button type="button" className="ap-pill change" onClick={startChange}><PencilLine size={19}/>Mudar algo</button>
        </div>}
        {mode === 'pick' && <div className="ap-pick" key="pick">
          <p className="ap-hint"><span className="ap-tap" aria-hidden="true"/>Toque na foto que você quer mudar</p>
          <div className="ap-pick-actions">
            <button type="button" className="ap-pill quiet" onClick={() => pick(0)}><LayoutGrid size={16}/>A lâmina toda</button>
            <button type="button" className="ap-pill quiet" onClick={() => setMode('view')}>Cancelar</button>
          </div>
        </div>}
        {mode === 'form' && draft && <form className="ap-card" key="form" onSubmit={saveRequest}>
          <div className="ap-card-head">
            {draft.photo ? <span className="ap-num">{draft.photo}</span> : <span className="ap-num whole"><LayoutGrid size={14}/></span>}
            <strong>{draft.photo ? `Foto ${draft.photo}` : 'A lâmina toda'}</strong>
            {photos.length > 0 && <button type="button" className="ap-link" onClick={() => { setDraft(null); setMode('pick'); }}>trocar</button>}
            <button type="button" className="ap-x" aria-label="Cancelar" onClick={() => { setDraft(null); setMode('view'); }}><X size={17}/></button>
          </div>
          <div className="ap-choices">{actions.map((a, i) => { const Icon = ICONS[a]; return <button type="button" key={a} style={{'--i': i} as CSSProperties} aria-pressed={draft.action === a} onClick={() => setDraft({...draft, action: a})}><Icon size={18}/>{a}</button>; })}</div>
          {draft.action && <div className="ap-detail">
            <textarea ref={detail} value={draft.detail} maxLength={MAX_COMMENT_LENGTH} rows={2} onChange={e => setDraft({...draft, detail: e.target.value})}
              placeholder={draft.action === 'Outro' ? 'Conte o que você quer mudar' : 'Quer explicar? (opcional)'}/>
            <button type="submit" className="ap-btn" disabled={sending || (draft.action === 'Outro' && !draft.detail.trim())}><Check size={17}/>{sending ? 'Anotando…' : 'Anotar'}</button>
          </div>}
        </form>}
        {toast && <span className="ap-toast" key={toast.key} role="status"><Check size={14}/>{toast.text}</span>}
      </div>}
      {error && !finish && <p className="ap-error" role="alert">{error}</p>}

      {pageGroup && <ul className="ap-notes" aria-label="Ajustes desta lâmina">{pageGroup.items.map(item => { const Icon = ICONS[item.action] || MessageSquare; return <li key={item.id}>
        {item.photo ? <span className="ap-num">{item.photo}</span> : <span className="ap-num whole"><LayoutGrid size={13}/></span>}
        <span className="ap-note-text"><strong><Icon size={14}/>{item.action === 'Outro' ? 'Pedido' : item.action}</strong>{item.detail && <span>{item.detail}</span>}</span>
        {editable && <button type="button" className="ap-x" aria-label="Desfazer este ajuste" disabled={sending} onClick={() => void send({action: 'remove', comment: item.id})}><X size={15}/></button>}
      </li>; })}</ul>}

      <nav className="ap-strip" aria-label="Todas as lâminas">
        {approval.pages.map((p, i) => { const g = groups.find(x => x.position === i); return <button type="button" key={p.index} data-thumb={i} aria-label={p.label} aria-current={i === position} className={visited.has(i) ? 'seen' : ''} onClick={() => go(i)}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={image(i)} alt="" loading="lazy"/>
          {g ? <b className="change">{g.items.length}</b> : likeOf(p.index) && <b className="love"><Heart size={10} fill="currentColor"/></b>}
        </button>; })}
      </nav>
    </main>

    {editable && <footer className="ap-finish">
      <div className="ap-finish-info">
        {approval.status === 'changes' && !fresh ? <span className="ap-sent"><Check size={15}/>Ajustes enviados. Aguardando a nova versão.</span>
          : changes ? <span><b className="ap-count-pop" key={changes}>{fresh}</b> {fresh === 1 ? 'ajuste anotado' : 'ajustes anotados'}</span>
          : <span className="ap-progress"><i style={{width: `${(visited.size / total) * 100}%`}}/><small>Você viu {visited.size} de {total}</small></span>}
      </div>
      {fresh > 0 ? <button type="button" className="ap-btn dark" onClick={() => { setError(''); setFinish('submit'); }}><Send size={16}/>Enviar ajustes</button>
        : approval.status !== 'changes' && <button type="button" className="ap-btn" onClick={() => { setError(''); setFinish('approve'); }}><Check size={17}/>Aprovar álbum</button>}
    </footer>}

    <dialog ref={dialog} className="ap-dialog" onClose={() => setFinish(null)} aria-label={finish === 'approve' ? 'Aprovar o álbum' : 'Enviar ajustes'}>
      {finish && <form onSubmit={decide}>
        <button type="button" className="ap-x ap-dialog-x" aria-label="Fechar" onClick={() => setFinish(null)}><X size={18}/></button>
        {finish === 'approve' ? <>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <div className="ap-dialog-cover"><img src={image(0)} alt=""/><span><Check size={22}/></span></div>
          <h2>Aprovar o <em>álbum</em>?</h2>
          <p>O álbum segue para impressão exatamente como está.{visited.size < total && <> Você ainda não viu {plural(total - visited.size, 'lâmina', 'lâminas')}.</>}</p>
        </> : <>
          <h2>Enviar {fresh} <em>{fresh === 1 ? 'ajuste' : 'ajustes'}</em>?</h2>
          <ul className="ap-summary">{groups.map(g => <li key={g.position}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={image(g.position)} alt=""/>
            <span><strong>{g.label}</strong>{g.items.map(i => <small key={i.id}>{i.photo ? `Foto ${i.photo}` : 'Lâmina toda'} · {i.action === 'Outro' ? i.detail : i.action}</small>)}</span>
          </li>)}</ul>
        </>}
        <label className="ap-name-field"><span>Seu nome</span>
          <input value={name} maxLength={MAX_NAME_LENGTH} onChange={e => setName(e.target.value)} placeholder="Ex.: Ana e Pedro" autoComplete="name" required autoFocus={!name}/></label>
        {error && <p className="ap-error" role="alert">{error}</p>}
        <button type="submit" className={'ap-btn wide' + (finish === 'submit' ? ' dark' : '')} disabled={sending || !name.trim()}>
          {finish === 'approve' ? <><Check size={18}/>{sending ? 'Aprovando…' : 'Sim, aprovar'}</> : <><Send size={16}/>{sending ? 'Enviando…' : 'Enviar ao fotógrafo'}</>}
        </button>
      </form>}
    </dialog>
  </section>;
}

function Brand() {
  // eslint-disable-next-line @next/next/no-img-element
  return <img className="ap-logo" src="/brand/zangraf-660.png" alt="Zangraf" width={110} height={30}/>;
}

/** Papel picado da aprovação: poucas peças, só transform e opacity, e some sozinho. */
function Confetti() {
  const colors = ['#fdf153', '#777b65', '#252720', '#e8336f', '#c9bc2a'];
  return <div className="ap-confetti" aria-hidden="true">{Array.from({length: 26}, (_, i) =>
    <i key={i} style={{'--x': `${((i * 37) % 100) - 50}vw`, '--r': `${(i * 53) % 360}deg`, '--d': `${(i % 7) * 60}ms`, '--c': colors[i % colors.length]} as CSSProperties}/>)}</div>;
}
