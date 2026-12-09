'use client';
import {useState} from 'react';
import {FileCheck} from 'lucide-react';
import {adminApi} from './admin-ui';

type Acceptance = {order_id: string; user_id: string; accepted: boolean; version: string; notice_text: string; accepted_at: string};
type Approval = {id: string; origin: 'pedido' | 'link'; user_id: string; project_id: string; project_version: string; approved_by: string; reference: {files?: string[]; link?: string}; approved_at: string};
const when = (value: string) => new Date(value).toLocaleString('pt-BR', {timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'medium'});

/** Aceite do aviso de personalizado e aprovações de diagramação de um pedido. */
export function AdminOrderAcceptances({orderId}: {orderId: string}) {
  const [data, setData] = useState<{acceptance: Acceptance | null; approvals: Approval[]} | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  async function load() {
    setLoading(true); setError('');
    try { setData(await adminApi(`pedidos/${encodeURIComponent(orderId)}/aceites`)); }
    catch (cause) { setError((cause as Error).message); }
    finally { setLoading(false); }
  }
  return <section className="aw-production-files" aria-label="Aceites e aprovações">
    <button type="button" className="ax-act" disabled={loading} onClick={load}><FileCheck size={14} aria-hidden="true"/>{loading ? 'Carregando…' : data ? 'Atualizar aceites' : 'Aceites e aprovações'}</button>
    {error && <p role="alert">{error}</p>}
    {data && <>
      {data.acceptance ? <>
        <p><strong>Aviso de produto personalizado: aceito.</strong> {when(data.acceptance.accepted_at)} (horário de Brasília) · versão {data.acceptance.version}</p>
        <p><small>Pedido {data.acceptance.order_id} · Cliente {data.acceptance.user_id}</small></p>
        <details><summary>Texto aceito</summary><p style={{whiteSpace: 'pre-line'}}>{data.acceptance.notice_text}</p></details>
      </> : <p>Sem aceite registrado (sem item personalizável ou pedido anterior a esta regra).</p>}
      {data.approvals.length ? <ul className="aw-file-list">{data.approvals.map(item => <li key={item.id}><div>
        <strong>{item.origin === 'pedido' ? 'Diagramação aprovada ao finalizar' : 'Diagramação aprovada pelo link'}</strong>
        <small>{item.approved_by}{item.origin === 'link' ? ' (nome digitado, não conferido)' : ''} · {when(item.approved_at)}</small>
        <small>Cliente {item.user_id} · Projeto {item.project_id} · versão {item.project_version}</small>
        {!!item.reference.files?.length && <details><summary>Arquivos aprovados ({item.reference.files.length})</summary><small style={{whiteSpace: 'pre-line'}}>{item.reference.files.join('\n')}</small></details>}
      </div></li>)}</ul> : <p>Nenhuma aprovação de diagramação registrada.</p>}
    </>}
  </section>;
}
