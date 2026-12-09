'use client';
import {useCallback, useEffect, useRef, useState, useSyncExternalStore, type CSSProperties} from 'react';
import {Bell, Check, CircleAlert, Copy, ExternalLink, Heart, LayoutGrid, Mail, PencilLine, RefreshCw, Send, Trash2} from 'lucide-react';
import type {LayoutProject} from '@/lib/layout-projects';
import {countRequests, emailShareUrl, groupRequests, parseComment, whatsappShareUrl, type OwnerApproval} from '@/lib/approval';
import {clearUploadError, subscribeUploads, uploadApproval, uploadJob} from './approval-upload';
import './diagrammer-approval.css';

const dateFormat = new Intl.DateTimeFormat('pt-BR', {day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo'});
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
type State = 'none' | 'sending' | 'stalled' | 'waiting' | 'reviewing' | 'changes' | 'approved';

async function call(url: string, init?: RequestInit) {
  const response = await fetch(url, init);
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.message || 'Não foi possível falar com o servidor. Tente novamente.');
  return data;
}

/** Envio do álbum para o cliente final aprovar e acompanhamento das respostas. */
export function ApprovalPanel({project, busy, onGoToPage, onEditPage, onLoaded}: {project: LayoutProject; busy: boolean;
  /** Mostra a lâmina na pré-view e pisca a foto do pedido. */ onGoToPage: (index: number, photo?: number) => void;
  /** Fecha a pré-view e abre a lâmina no editor para corrigir. */ onEditPage: (index: number) => void;
  /** Avisa os pedidos atuais (para marcar as fotos no álbum 3D). */ onLoaded?: (approval: OwnerApproval | null) => void}) {
  const [approval, setApproval] = useState<OwnerApproval | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const [emailOpen, setEmailOpen] = useState(false);
  const [email, setEmail] = useState('');
  const [celebrate, setCelebrate] = useState(0);
  const job = useSyncExternalStore(subscribeUploads, () => uploadJob(project.id), () => null);
  const lastStatus = useRef<string | null>(null);

  const load = useCallback(async (quiet = false) => {
    if (!quiet) { setLoading(true); setError(''); }
    try {
      const found: OwnerApproval | null = (await call(`/api/aprovacao?projeto=${encodeURIComponent(project.id)}`)).approval;
      // Aprovado enquanto o painel estava aberto: comemora uma vez.
      if (found?.status === 'approved' && lastStatus.current && lastStatus.current !== 'approved') setCelebrate(Date.now());
      lastStatus.current = found?.status ?? null;
      setApproval(found); onLoaded?.(found);
    } catch (e) { if (!quiet) setError((e as Error).message); }
    finally { if (!quiet) setLoading(false); }
  }, [project.id, onLoaded]);
  useEffect(() => { void load(); }, [load]);
  // Terminou um envio (mesmo começado com o painel fechado): recarrega.
  const running = !!job?.running;
  useEffect(() => { if (!running) void load(true); }, [running, load]);
  // Respostas do cliente aparecem sozinhas enquanto o painel está aberto.
  useEffect(() => {
    if (!approval || approval.status === 'approved' || running) return;
    const timer = window.setInterval(() => { if (document.visibilityState === 'visible') void load(true); }, 20_000);
    return () => window.clearInterval(timer);
  }, [approval, running, load]);

  async function send() {
    if (approval && approval.status !== 'uploading' && !approval.pending && !window.confirm('Enviar uma versão nova para o cliente? O link continua o mesmo. Até a nova versão terminar de subir, o cliente vê a atual, e os pedidos anteriores ficam guardados.')) return;
    setError(''); setCopied(false);
    await uploadApproval(project);
  }
  async function remove() {
    if (!approval || !window.confirm('Encerrar este link? O cliente não vai mais conseguir abrir, e os pedidos serão apagados.')) return;
    try { await call(`/api/aprovacao?id=${approval.id}`, {method: 'DELETE'}); setApproval(null); onLoaded?.(null); lastStatus.current = null; }
    catch (e) { setError((e as Error).message); }
  }

  const link = approval ? `${window.location.origin}/aprovar/${approval.token}` : '';
  async function copy() {
    try { await navigator.clipboard.writeText(link); setCopied(true); window.setTimeout(() => setCopied(false), 2200); }
    catch { window.prompt('Copie o link:', link); }
  }

  const current = approval?.comments.filter(c => c.version === approval.version) || [];
  const likes = current.filter(c => parseComment(c.body).like).length;
  const groups = approval ? groupRequests(approval) : [];
  const changes = countRequests(groups);
  const published = !!approval && approval.status !== 'uploading';
  const stalled = !running && !!approval && (approval.status === 'uploading' || !!approval.pending);
  const state: State = running ? 'sending' : stalled ? 'stalled' : !approval ? 'none'
    : approval.status === 'approved' ? 'approved' : approval.status === 'changes' ? 'changes' : changes ? 'reviewing' : 'waiting';
  const decided = approval?.approvedBy ? `por ${approval.approvedBy}${approval.approvedAt ? ` · ${dateFormat.format(new Date(approval.approvedAt))}` : ''}` : '';
  const percent = job && job.total ? Math.round((job.done / job.total) * 100) : 0;
  const shownError = error || (!running && job?.error) || '';

  const hero: Record<State, {title: string; text: string}> = {
    none: {title: 'Mostre o álbum ao cliente', text: 'Ele folheia, marca o que quer mudar e aprova. Sem criar conta.'},
    sending: {title: 'Enviando prévias', text: job?.label ? `${job.label} · ${Math.min(job.done + 1, job.total)} de ${job.total}` : ''},
    stalled: {title: 'O envio parou', text: approval?.status === 'uploading' ? 'O cliente ainda não vê o álbum. Continue o envio para liberar o link.' : 'O cliente continua vendo a versão anterior.'},
    waiting: {title: 'Aguardando o cliente', text: approval?.notifyTo ? 'Você recebe um e-mail quando ele aprovar ou pedir ajustes.' : 'As respostas aparecem aqui.'},
    reviewing: {title: 'O cliente está revisando', text: `${plural(changes, 'anotação', 'anotações')} até agora. Você é avisado quando ele terminar.`},
    changes: {title: `${plural(changes, 'ajuste pedido', 'ajustes pedidos')}`, text: decided},
    approved: {title: 'Álbum aprovado', text: decided},
  };

  return <div className="apv" data-state={state}>
    <div className="apv-head">
      <small>Aprovação do cliente</small>
      {approval && <button type="button" className="apv-icon" aria-label="Atualizar" title="Atualizar" disabled={loading || running} onClick={() => void load()}><RefreshCw size={15} className={loading ? 'spin' : ''}/></button>}
    </div>

    {loading && !approval && !running ? <div className="apv-skeleton" aria-label="Carregando"><i/><i/><i/></div> : <>
      <section className="apv-hero" key={state}>
        <div className="apv-art" aria-hidden="true">
          {state === 'none' && <span className="apv-book"><i/><i/><b/></span>}
          {state === 'sending' && <svg className="apv-ring" viewBox="0 0 48 48"><circle cx="24" cy="24" r="21"/><circle cx="24" cy="24" r="21" style={{strokeDashoffset: 132 - (132 * percent) / 100}}/><text x="24" y="24" dy=".35em">{percent}%</text></svg>}
          {state === 'stalled' && <span className="apv-badge warn"><CircleAlert size={22}/></span>}
          {state === 'waiting' && <span className="apv-badge wait"><Send size={19}/></span>}
          {state === 'reviewing' && <span className="apv-badge review"><PencilLine size={20}/></span>}
          {state === 'changes' && <span className="apv-badge change">{changes}</span>}
          {state === 'approved' && <svg className="apv-seal" viewBox="0 0 48 48"><circle cx="24" cy="24" r="21"/><path d="M14 25l7 7 13-15"/></svg>}
        </div>
        <div className="apv-hero-text"><h3>{hero[state].title}</h3>{hero[state].text && <p>{hero[state].text}</p>}</div>
        {state === 'approved' && celebrate > 0 && <span className="apv-confetti" key={celebrate} aria-hidden="true">{Array.from({length: 14}, (_, i) => <i key={i} style={{'--i': i} as CSSProperties}/>)}</span>}
      </section>

      {state === 'sending' && job && <div className="apv-tiles" aria-hidden="true">{Array.from({length: Math.min(job.total, 40)}, (_, i) => {
        const at = Math.floor((i / Math.min(job.total, 40)) * job.total);
        return <i key={i} className={at < job.done ? 'done' : at === job.done ? 'now' : ''}/>;
      })}</div>}
      {state === 'sending' && <p className="apv-note">Pode fechar este painel e continuar editando. Só não feche a página.</p>}

      {state === 'none' && <button type="button" className="apv-btn primary" disabled={busy} onClick={() => void send()}><Send size={16}/><span className="dm-ink-label">Criar link de aprovação</span></button>}
      {state === 'stalled' && <button type="button" className="apv-btn primary" disabled={busy} onClick={() => { clearUploadError(project.id); void send(); }}><RefreshCw size={15}/><span className="dm-ink-label">Continuar envio</span></button>}
      {shownError && <p className="apv-error" role="alert">{shownError}</p>}

      {published && !running && <div className="apv-share">
        <div className="apv-link">
          <span title={link}>{link.replace(/^https?:\/\//, '')}</span>
          <button type="button" className={'apv-copy' + (copied ? ' done' : '')} onClick={() => void copy()} aria-label="Copiar link">{copied ? <Check size={15}/> : <Copy size={15}/>}<em>{copied ? 'Copiado' : 'Copiar'}</em></button>
        </div>
        <div className="apv-channels">
          <a className="apv-chip wa" href={whatsappShareUrl(link, approval!.albumName)} target="_blank" rel="noopener noreferrer"><WhatsAppLogo/>WhatsApp</a>
          <button type="button" className={'apv-chip' + (emailOpen ? ' on' : '')} aria-expanded={emailOpen} onClick={() => setEmailOpen(o => !o)}><Mail size={15}/>E-mail</button>
          <a className="apv-chip" href={link} target="_blank" rel="noopener noreferrer" title="Ver como o cliente vê"><ExternalLink size={15}/>Abrir</a>
        </div>
        {emailOpen && <form className="apv-email" onSubmit={e => { e.preventDefault(); window.location.href = emailShareUrl(link, approval!.albumName, email); }}>
          <input type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="E-mail do cliente" aria-label="E-mail do cliente" autoComplete="off" autoFocus/>
          <button type="submit" className="apv-btn primary small"><Send size={14}/><span className="dm-ink-label">Enviar</span></button>
        </form>}
        {approval!.notifyTo && <p className="apv-notify"><Bell size={13}/>Avisos para {approval!.notifyTo}</p>}
      </div>}

      {published && (changes > 0 || likes > 0) && <div className="apv-stats">
        {likes > 0 && <span className="love"><Heart size={13} fill="currentColor"/>{plural(likes, 'lâmina amada', 'lâminas amadas')}</span>}
        {changes > 0 && <span className="change"><PencilLine size={13}/>{plural(changes, 'ajuste', 'ajustes')}</span>}
      </div>}

      {published && groups.length > 0 && <div className="apv-groups">{groups.map((g, gi) => <section key={g.page} className="apv-group" style={{'--i': gi} as CSSProperties}>
        <header><strong>{g.label}</strong><button type="button" className="apv-fix" onClick={() => onEditPage(g.page)}><PencilLine size={13}/>Corrigir</button></header>
        <ul>{g.items.map(item => <li key={item.id}><button type="button" onClick={() => onGoToPage(g.page, item.photo || undefined)}>
          {item.photo ? <b className="apv-num">{item.photo}</b> : <b className="apv-num whole"><LayoutGrid size={12}/></b>}
          <span><strong>{item.action === 'Outro' ? 'Pedido' : item.action}</strong>{item.detail && <em>{item.detail}</em>}<small>{item.author} · {dateFormat.format(new Date(item.createdAt))}</small></span>
        </button></li>)}</ul>
      </section>)}</div>}

      {approval && !running && <div className="apv-foot">
        {state !== 'stalled' && <button type="button" className="apv-btn" disabled={busy} onClick={() => void send()}><Send size={15}/>Enviar versão atualizada</button>}
        <button type="button" className="apv-remove" onClick={() => void remove()}><Trash2 size={13}/>Encerrar link</button>
      </div>}
    </>}
  </div>;
}

/** A logo oficial do WhatsApp (o balão com o telefone, branco no verde), como no ícone do aplicativo. */
function WhatsAppLogo() {
  return <svg className="apv-wa-logo" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
    <rect width="24" height="24" rx="6" fill="#25D366"/>
    <path transform="translate(4 4) scale(.6667)" fill="#fff" d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 0 1-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 0 1-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 0 1 2.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0 0 12.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 0 0 5.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 0 0-3.48-8.413Z"/>
  </svg>;
}
