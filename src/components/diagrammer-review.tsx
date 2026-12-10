'use client';
import {useEffect, useRef, type CSSProperties} from 'react';
import {ArrowRight, Check, X} from 'lucide-react';
import {ISSUE_INFO, issueGroups, pageLabel, type AlbumIssue, type IssueGroup} from '@/lib/album-check';
import type {LayoutProject} from '@/lib/layout-projects';
import './diagrammer-review.css';

const PAGE_CHIPS = 5;

/** Identifica um aviso e o que ele aponta: fechado, só volta se aparecer um problema novo do mesmo tipo. */
export const groupKey = (group: IssueGroup) => group.kind + ':' + group.issues.map(issue => [issue.page, issue.frame, issue.textId, issue.kind === 'low-dpi' || issue.kind === 'limit-dpi' ? issue.dpi : ''].join('.')).join('|');

/** Desenho animado de cada aviso. */
function Art({kind}: {kind: IssueGroup['kind']}) {
  if (kind === 'blank-cover') return <span className="dr-art dr-cover"><i/><b/></span>;
  if (kind === 'empty-spread') return <span className="dr-art dr-spread"><i/><i/><b/></span>;
  if (kind === 'empty-frame') return <span className="dr-art dr-frame"><i/><b/></span>;
  if (kind === 'low-dpi' || kind === 'limit-dpi') return <span className={'dr-art dr-pixels' + (kind === 'low-dpi' ? ' is-low' : '')}>{Array.from({length: 16}, (_, i) => <i key={i} style={{'--i': (i * 7) % 16} as CSSProperties}/>)}</span>;
  if (kind === 'face-margin') return <span className="dr-art dr-face"><i/><b/></span>;
  if (kind === 'duplicate') return <span className="dr-art dr-twins"><i/><b/></span>;
  return <span className="dr-art dr-text"><i>Aa</i><b/></span>;
}

function Meter({group}: {group: IssueGroup}) {
  const worst = Math.round(Math.min(...group.issues.map(issue => issue.dpi ?? Infinity)));
  if (!Number.isFinite(worst)) return null;
  return <span className="dr-meter"><span className="dr-meter-bar" aria-hidden="true"><i style={{'--w': Math.min(100, worst / 3) + '%'} as CSSProperties}/><b/></span><span>{group.issues.length > 1 ? 'A pior está com' : 'Está com'} <strong>{worst} DPI</strong> · o ideal é 300</span></span>;
}

/** Revisão antes de finalizar: um aviso por tipo de problema, que pode ser fechado, e um único botão para seguir. */
export function AlbumReview({project, issues, checking, blocked, dismissed, onDismiss, onGo, onClose, onFinish}: {
  project: LayoutProject; issues: AlbumIssue[]; checking: boolean; /** Motivo que impede a impressão. */ blocked: string; dismissed: ReadonlySet<string>;
  onDismiss: (key: string) => void; onGo: (issue: AlbumIssue) => void; onClose: () => void; onFinish: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { const element = dialog.current; if (element && !element.open) element.showModal(); return () => element?.close(); }, []);
  const groups = issueGroups(issues).filter(group => !dismissed.has(groupKey(group)));
  const clean = !checking && !groups.length && !blocked;
  return <dialog ref={dialog} className="dr" aria-labelledby="dr-title" onCancel={event => { event.preventDefault(); onClose(); }} onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
    <div className="dr-card">
      <span className="dr-ink" aria-hidden="true"><i/><i/><i/><i/><i/></span>
      <button type="button" className="dr-x dr-close" aria-label="Fechar revisão" onClick={onClose}><X size={19}/></button>
      <header className="dr-head">
        <span className={'dr-book' + (checking ? ' is-checking' : clean ? ' is-clean' : '')} aria-hidden="true"><i/><i/><b/>{clean && <Check size={22} strokeWidth={3}/>}</span>
        <div><h2 id="dr-title">{checking ? 'Conferindo seu álbum…' : clean ? 'Tudo certo!' : 'Vale uma última olhada'}</h2>
          <p role="status">{checking ? 'Só um instante: estamos olhando cada página.' : clean ? 'Seu álbum está pronto para seguir.' : blocked && !groups.length ? 'Falta resolver um ponto para seguir.' : 'Revise os pontos abaixo. Se for de propósito, é só fechar o aviso.'}</p></div>
      </header>
      {!checking && blocked && <p className="dr-blocked" role="alert">{blocked}</p>}
      {!checking && !!groups.length && <ul className="dr-list">{groups.map((group, i) => {
        const info = ISSUE_INFO[group.kind];
        const pages = [...new Map(group.issues.map(issue => [issue.page, issue])).values()];
        return <li key={group.kind} className={'dr-item is-' + group.level} style={{'--i': i} as CSSProperties}>
          <Art kind={group.kind}/>
          <div className="dr-copy">
            <h3>{info.title}</h3>
            <p>{info.hint}</p>
            {(group.kind === 'low-dpi' || group.kind === 'limit-dpi') && <Meter group={group}/>}
            <div className="dr-pages">{pages.slice(0, PAGE_CHIPS).map(issue => <button type="button" key={issue.page} onClick={() => onGo(issue)}>{pageLabel(project, issue.page)}</button>)}{pages.length > PAGE_CHIPS && <span>e mais {pages.length - PAGE_CHIPS}</span>}</div>
          </div>
          <button type="button" className="dr-x" aria-label={'Fechar aviso: ' + info.title} title="Fechar aviso" onClick={() => onDismiss(groupKey(group))}><X size={16}/></button>
        </li>;
      })}</ul>}
      <div className="dr-foot"><button type="button" className="dr-finish" disabled={checking || !!blocked} onClick={onFinish}><span className="zg-ring" aria-hidden="true"/>Finalizar<ArrowRight size={19} aria-hidden="true"/></button></div>
    </div>
  </dialog>;
}
