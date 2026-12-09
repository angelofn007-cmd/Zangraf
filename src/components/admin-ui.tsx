'use client';
import type {ReactNode} from 'react';

/** Chamada às rotas /api/admin/*, com a mensagem de erro do servidor em português. */
export async function adminApi<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch('/api/admin/' + path, {cache: 'no-store', ...init, headers: {'Content-Type': 'application/json', ...init?.headers}});
  let result: unknown = null;
  try { result = await response.json(); } catch { /* resposta sem JSON */ }
  if (!response.ok) {
    const error = new Error((result as {message?: string} | null)?.message || 'Não foi possível concluir. Tente novamente.') as Error & {status?: number; data?: unknown};
    error.status = response.status; error.data = result;
    throw error;
  }
  return result as T;
}

export const money = (cents: string | number | null) => cents === null ? 'A definir' : (Number(cents) / 100).toLocaleString('pt-BR', {style: 'currency', currency: 'BRL'});
export const dateTime = (value: string | null | undefined) => value ? new Date(value).toLocaleString('pt-BR', {dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Sao_Paulo'}) : '—';

/** Impressora que "imprime" uma folha enquanto carrega. Decorativa: o texto é o que conta. */
export function PrinterLoader({label = 'Carregando…', compact = false}: {label?: string; compact?: boolean}) {
  return <div className={'ax-printer' + (compact ? ' compact' : '')} role="status" aria-live="polite">
    <svg viewBox="0 0 120 100" aria-hidden="true" focusable="false">
      <defs><clipPath id="ax-printer-out"><rect x="0" y="57" width="120" height="43"/></clipPath></defs>
      <rect className="ax-printer-tray" x="34" y="6" width="52" height="24" rx="2"/>
      <rect className="ax-printer-body" x="12" y="24" width="96" height="36" rx="9"/>
      <rect className="ax-printer-panel" x="20" y="31" width="34" height="6" rx="3"/>
      <circle className="ax-printer-led" cx="94" cy="34" r="3"/>
      <rect className="ax-printer-slot" x="28" y="52" width="64" height="5" rx="2.5"/>
      <g clipPath="url(#ax-printer-out)">
        <g className="ax-printer-sheet">
          <rect x="33" y="18" width="54" height="40" rx="1.5" className="ax-sheet-paper"/>
          <rect x="38" y="23" width="21" height="16" rx="1" className="ax-sheet-photo a"/>
          <rect x="61" y="23" width="21" height="16" rx="1" className="ax-sheet-photo b"/>
          <rect x="38" y="42" width="44" height="3" rx="1.5" className="ax-sheet-line"/>
          <rect x="38" y="48" width="30" height="3" rx="1.5" className="ax-sheet-line"/>
        </g>
      </g>
    </svg>
    <span>{label}</span>
  </div>;
}

/** Barra de progresso indeterminada, como papel correndo na alimentação. */
export function PaperFeed({label}: {label: string}) {
  return <div className="ax-feed" role="progressbar" aria-label={label} aria-busy="true"><span/></div>;
}

export type Tone = 'ok' | 'warn' | 'error' | 'info' | 'muted';
export function Pill({tone = 'muted', children, title}: {tone?: Tone; children: ReactNode; title?: string}) {
  return <span className={'ax-pill ' + tone} title={title}>{children}</span>;
}

/** Grupo de filtros em pílulas (radio acessível). A contagem aparece só no filtro escolhido. */
export function Chips<T extends string>({label, value, options, onChange}: {label: string; value: T; options: {value: T; label: string; count?: number}[]; onChange: (value: T) => void}) {
  return <div className="ax-chips" role="radiogroup" aria-label={label}>
    {options.map(option => <button type="button" role="radio" aria-checked={value === option.value} key={option.value} className={value === option.value ? 'on' : ''} onClick={() => onChange(option.value)}>
      {option.label}{option.count !== undefined && value === option.value && <small>{option.count}</small>}
    </button>)}
  </div>;
}

export function Card({title, description, actions, children, className = ''}: {title?: ReactNode; description?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string}) {
  return <section className={'aw-panel ax-card ' + className}>
    {(title || actions) && <div className="aw-panel-heading"><div>{title && <h2>{title}</h2>}{description && <p>{description}</p>}</div>{actions && <div className="ax-card-actions">{actions}</div>}</div>}
    <div className="ax-card-body">{children}</div>
  </section>;
}
