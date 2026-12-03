'use client';
import {useCallback, useEffect, useState} from 'react';
import {adminApi, dateTime, Pill} from './admin-ui';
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
  return <section className="aw-panel ax-card"><div className="aw-panel-heading"><div><h2>Denúncias de direitos autorais</h2><p>Nada é removido automaticamente. Toda mudança precisa de justificativa.</p></div></div><div className="ax-card-body">
    {!rows ? <p>Carregando…</p> : rows.length ? <ul className="aw-file-list">{rows.map(row => <li key={row.id}><div><strong>{row.protocol}</strong><small>{row.name} · {dateTime(row.created_at)}</small></div><Pill>{REPORT_STATUSES[row.status]}</Pill><button type="button" className="aw-button aw-secondary" onClick={() => void open(row.id)}>Abrir</button></li>)}</ul> : <p>Nenhuma denúncia.</p>}
    {detail && <section aria-label="Denúncia aberta"><h3>{detail.report.protocol}</h3><p>{detail.report.name} · {detail.report.email} · {RELATIONS[detail.report.relation]}</p>
      <p><strong>Confirmação por e-mail:</strong> {detail.report.confirmation_sent ? 'enviada' : 'não enviada'}</p>
      {([['Obra', detail.report.work], ['Onde', detail.report.location], ['Relato', detail.report.details]] as const).map(([label, text]) => <p key={label} style={{whiteSpace: 'pre-line', overflowWrap: 'anywhere'}}><strong>{label}:</strong> {text}</p>)}
      {detail.files.map(file => <p key={file.id}><a className="aw-button aw-secondary" href={'/api/admin/denuncias/arquivos/' + file.id} download>{file.filename}</a></p>)}
      <form onSubmit={save}><label>Situação <select value={status} onChange={event => setStatus(event.target.value as ReportStatus)}>{Object.entries(REPORT_STATUSES).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label>
        <label>Justificativa <textarea required minLength={5} maxLength={3000} rows={3} value={reason} onChange={event => setReason(event.target.value)}/></label><button className="aw-button" disabled={busy}>Registrar decisão</button></form>
      <h4>Histórico</h4><ul>{detail.history.map(item => <li key={item.id}>{dateTime(item.created_at)} · {item.admin ?? 'Sistema'} · {item.action}{item.to_status ? `: ${REPORT_STATUSES[item.to_status]}` : ''}{item.reason ? ` — ${item.reason}` : ''}</li>)}</ul></section>}
  </div></section>;
}
