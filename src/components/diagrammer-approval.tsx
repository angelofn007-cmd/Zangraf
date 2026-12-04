'use client';
import {useCallback, useEffect, useRef, useState, useSyncExternalStore, type CSSProperties} from 'react';
import {Bell, Check, CircleAlert, Copy, ExternalLink, Heart, LayoutGrid, Mail, MessageCircle, PencilLine, RefreshCw, Send, Trash2} from 'lucide-react';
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

      {state === 'none' && <button type="button" className="apv-btn primary" disabled={busy} onClick={() => void send()}><Send size={16}/>Criar link de aprovação</button>}
      {state === 'stalled' && <button type="button" className="apv-btn primary" disabled={busy} onClick={() => { clearUploadError(project.id); void send(); }}><RefreshCw size={15}/>Continuar envio</button>}
      {shownError && <p className="apv-error" role="alert">{shownError}</p>}

      {published && !running && <div className="apv-share">
        <div className="apv-link">
          <span title={link}>{link.replace(/^https?:\/\//, '')}</span>
          <button type="button" className={'apv-copy' + (copied ? ' done' : '')} onClick={() => void copy()} aria-label="Copiar link">{copied ? <Check size={15}/> : <Copy size={15}/>}<em>{copied ? 'Copiado' : 'Copiar'}</em></button>
        </div>
        <div className="apv-channels">
          <a className="apv-chip wa" href={whatsappShareUrl(link, approval!.albumName)} target="_blank" rel="noopener noreferrer"><MessageCircle size={15}/>WhatsApp</a>
          <button type="button" className={'apv-chip' + (emailOpen ? ' on' : '')} aria-expanded={emailOpen} onClick={() => setEmailOpen(o => !o)}><Mail size={15}/>E-mail</button>
          <a className="apv-chip" href={link} target="_blank" rel="noopener noreferrer" title="Ver como o cliente vê"><ExternalLink size={15}/>Abrir</a>
        </div>
        {emailOpen && <form className="apv-email" onSubmit={e => { e.preventDefault(); window.location.href = emailShareUrl(link, approval!.albumName, email); }}>
          <input type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="E-mail do cliente" aria-label="E-mail do cliente" autoComplete="off" autoFocus/>
          <button type="submit" className="apv-btn primary small"><Send size={14}/>Enviar</button>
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
