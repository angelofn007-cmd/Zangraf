'use client';
import {useCallback, useEffect, useState} from 'react';
import {Check, Download, Eye, Flag, X} from 'lucide-react';
import {adminApi, dateTime, Pill, PrinterLoader} from './admin-ui';
import {RELATIONS, REPORT_STATUSES, type ReportStatus} from '@/lib/ip-reports';
type Row = {id: string; protocol: string; name: string; status: ReportStatus; created_at: string};
type Detail = {report: Row & {email: string; relation: keyof typeof RELATIONS; work: string; location: string; details: string; confirmation_sent: boolean}; files: {id: string; filename: string; size_bytes: number}[]; history: {id: string; action: string; from_status: ReportStatus | null; to_status: ReportStatus | null; reason: string | null; created_at: string; admin: string | null}[]};

export function AdminDenuncias({onNotice, onError}: {onNotice: (message: string) => void; onError: (message: string) => void}) {
  const [rows, setRows] = useState<Row[] | null>(null); const [detail, setDetail] = useState<Detail | null>(null); const [status, setStatus] = useState<ReportStatus>('em_analise'); const [reason, setReason] = useState(''); const [busy, setBusy] = useState(false);
  const load = useCallback(() => { adminApi<{reports: Row[]}>('denuncias').then(data => setRows(data.reports)).catch(error => { setRows([]); onError(error.message); }); }, [onError]);
  useEffect(load, [load]);
  async function open(id: string) { try { const data = await adminApi<Detail>('denuncias/' + id); setDetail(data); setStatus(data.report.status); setReason(''); } catch (error) { onError((error as Error).message); } }
  async function save(event: React.FormEvent) {
    event.preventDefault(); if (!detail) return; setBusy(true);
    try { await adminApi('denuncias/' + detail.report.id, {method: 'PATCH', body: JSON.stringify({status, reason})}); onNotice('Decisão registrada.'); load(); await open(detail.report.id); }
    catch (error) { onError((error as Error).message); } finally { setBusy(false); }
  }
  return <section className="aw-panel ax-card"><div className="aw-panel-heading"><div><h2>Denúncias de direitos autorais</h2></div></div><div className="ax-card-body">
    {!rows ? <PrinterLoader label="Carregando…" compact/> : rows.length ? <ul className="aw-file-list ax-fan">{rows.map((row, index) => <li key={row.id} className={detail?.report.id === row.id ? 'is-open' : ''} style={{'--i': Math.min(index, 12)} as React.CSSProperties}><div><strong>{row.protocol}</strong><small>{row.name} · {dateTime(row.created_at)}</small></div><Pill tone={row.status === 'em_analise' ? 'warn' : 'muted'}>{REPORT_STATUSES[row.status]}</Pill><button type="button" className="ax-act" onClick={() => void open(row.id)}><Eye size={14} aria-hidden="true"/>Abrir</button></li>)}</ul> : <div className="aw-empty"><Flag size={32} aria-hidden="true"/><h2>Nenhuma denúncia.</h2></div>}
    {detail && <section className="ax-report" aria-label={'Denúncia ' + detail.report.protocol}>
      <header><div><h3>{detail.report.protocol}</h3><small>{detail.report.name} · <a href={'mailto:' + detail.report.email}>{detail.report.email}</a> · {RELATIONS[detail.report.relation]}</small></div><Pill tone={detail.report.confirmation_sent ? 'ok' : 'muted'}>{detail.report.confirmation_sent ? 'Confirmação enviada' : 'Sem confirmação por e-mail'}</Pill><button type="button" className="ax-act ax-act-icon" aria-label="Fechar denúncia" onClick={() => setDetail(null)}><X size={15} aria-hidden="true"/></button></header>
      <dl className="ax-report-facts">{([['Obra', detail.report.work], ['Onde', detail.report.location], ['Relato', detail.report.details]] as const).map(([label, text]) => <div key={label}><dt>{label}</dt><dd>{text}</dd></div>)}</dl>
      {!!detail.files.length && <div className="ax-row-buttons">{detail.files.map(file => <a key={file.id} className="ax-act" href={'/api/admin/denuncias/arquivos/' + file.id} download><Download size={14} aria-hidden="true"/>{file.filename}</a>)}</div>}
      <form className="aw-form ax-report-form" onSubmit={save}><label>Situação<select value={status} onChange={event => setStatus(event.target.value as ReportStatus)}>{Object.entries(REPORT_STATUSES).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label>
        <label>Justificativa<textarea required minLength={5} maxLength={3000} rows={3} value={reason} onChange={event => setReason(event.target.value)}/></label><div><button className="aw-button" disabled={busy}><Check size={16} aria-hidden="true"/>{busy ? 'Registrando…' : 'Registrar decisão'}</button></div></form>
      {!!detail.history.length && <><h4>Histórico</h4><ol className="ax-history">{detail.history.map(item => <li key={item.id}><time>{dateTime(item.created_at)}</time><span><strong>{item.admin ?? 'Sistema'}</strong> · {item.action}{item.to_status ? `: ${REPORT_STATUSES[item.to_status]}` : ''}{item.reason ? ` — ${item.reason}` : ''}</span></li>)}</ol></>}
    </section>}
  </div></section>;
}
