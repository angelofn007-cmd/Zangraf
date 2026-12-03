'use client';
import {useEffect, useState} from 'react';
import {BadgeCheck, RefreshCw, Search, Users} from 'lucide-react';
import {AdminCustomerConsents} from './admin-customer-consents';
import {adminApi, Chips, PaperFeed, Pill, PrinterLoader} from './admin-ui';

type Tier = 'todos' | 'primario' | 'certificado';
type Customer = {
  id: string; name: string; email: string; created_at: string; kind: 'F' | 'J' | null; document_masked: string;
  city: string | null; state: string | null; certified: boolean; sax_client_id: number | null; sax_synced_at: string | null; sax_error: string | null;
};
type Listing = {customers: Customer[]; total: number; profiles: boolean};

function SaxState({customer, syncing}: {customer: Customer; syncing: boolean}) {
  if (customer.sax_client_id) return <Pill tone="ok" title={customer.sax_synced_at ? 'Ligado em ' + new Date(customer.sax_synced_at).toLocaleString('pt-BR', {timeZone: 'America/Sao_Paulo'}) : undefined}>#{customer.sax_client_id}</Pill>;
  if (customer.sax_error) return <Pill tone="error" title={customer.sax_error}>Erro</Pill>;
  if (customer.certified) return <Pill tone="warn">{syncing ? 'Procurando…' : 'Pendente'}</Pill>;
  return <Pill>—</Pill>;
}

/** Aba "Clientes": contas do site, nível do cadastro e envio ao SAX. */
export function AdminClientes({connected, onNotice, onError}: {connected: boolean | null; onNotice: (message: string) => void; onError: (message: string) => void}) {
  const [tier, setTier] = useState<Tier>('todos');
  const [search, setSearch] = useState('');
  const [data, setData] = useState<Listing | null>(null);
  const [loading, setLoading] = useState(true);
  const [offset, setOffset] = useState(0);
  const [sending, setSending] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let current = true;
    setLoading(true);
    const timer = setTimeout(() => {
      adminApi<Listing>(`producao/cadastros?tier=${tier}&q=${encodeURIComponent(search.trim())}&offset=${offset}`)
        .then(result => { if (current) setData(result); })
        .catch(error => { if (current) { setData({customers: [], total: 0, profiles: false}); onError(error.message); } })
        .finally(() => { if (current) setLoading(false); });
    }, search ? 250 : 0);
    return () => { current = false; clearTimeout(timer); };
  }, [tier, search, offset, version, onError]);

  // Quem tem certificado e ainda está sem número é procurado (ou criado) no SAX sozinho.
  const pending = !!connected && !!data?.customers.some(c => c.certified && !c.sax_client_id && !c.sax_error);
  useEffect(() => {
    if (!pending) return;
    let current = true;
    setSyncing(true);
    adminApi<{sent: number; failed: number}>('producao/cadastros', {method: 'POST', body: JSON.stringify({pending: true})})
      .then(r => { if (current && r.sent + r.failed > 0) setVersion(v => v + 1); })
      .catch(error => { if (current) onError((error as Error).message); })
      .finally(() => { if (current) setSyncing(false); });
    return () => { current = false; setSyncing(false); };
  }, [pending, version, onError]);

  async function retry(customer: Customer) {
    if (sending) return;
    setSending(customer.id);
    try {
      const result = await adminApi<{saxClientId: number; existente: boolean}>('producao/cadastros', {method: 'POST', body: JSON.stringify({userId: customer.id})});
      onNotice(result.existente ? `Cliente encontrado no SAX: #${result.saxClientId}.` : `Cliente criado no SAX: #${result.saxClientId}.`);
    } catch (error) { onError((error as Error).message); }
    finally { setSending(null); setVersion(v => v + 1); }
  }

  const customers = data?.customers ?? [];
  return <section className="aw-panel ax-card" aria-labelledby="ax-clientes-title">
    <div className="aw-panel-heading"><div><h2 id="ax-clientes-title">Clientes da loja</h2><p>Todo cadastro começa com o login primário. Quem tem certificado recebe o número do SAX automaticamente.</p></div></div>
    <div className="ax-toolbar">
      <Chips<Tier> label="Filtrar clientes" value={tier} onChange={value => { setTier(value); setOffset(0); }} options={[{value: 'todos', label: 'Todos'}, {value: 'primario', label: 'Login primário'}, {value: 'certificado', label: 'Com certificado'}]}/>
      <label className="aw-search ax-search"><Search size={17} aria-hidden="true"/><span className="ax-sr">Buscar clientes</span><input type="search" placeholder="Nome, e-mail ou documento" value={search} onChange={event => { setSearch(event.target.value); setOffset(0); }}/></label>
    </div>
    {data && !data.profiles && <p className="ax-note">O cadastro completo de clientes ainda não foi ativado neste banco: todos aparecem como login primário.</p>}
    {connected === false && <p className="ax-note">Produção não conectada: os números do SAX aparecem quando a integração for configurada.</p>}
    {loading && !data ? <PrinterLoader label="Buscando clientes…"/> : <>
      {loading && <PaperFeed label="Atualizando lista"/>}
      {customers.length ? <div className="ax-table" role="table" aria-label="Clientes">
        <div className="ax-tr ax-th" role="row"><span role="columnheader">Nome</span><span role="columnheader">Tipo</span><span role="columnheader">Documento</span><span role="columnheader">Cidade/UF</span><span role="columnheader">SAX</span><span role="columnheader"><span className="ax-sr">Ações</span></span></div>
        <div className="ax-fan">{customers.map((customer, index) => <div className="ax-tr" role="row" key={customer.id} style={{'--i': Math.min(index, 12)} as React.CSSProperties}>
          <span role="cell" className="ax-person"><span className="aw-avatar" aria-hidden="true">{customer.name.slice(0, 1).toUpperCase()}</span><span><strong>{customer.name}{customer.certified && <BadgeCheck size={14} className="ax-cert" aria-label="Cadastro certificado"/>}</strong><small>{customer.email}</small></span></span>
          <span role="cell" data-label="Tipo">{customer.kind === 'J' ? 'PJ' : customer.kind === 'F' ? 'PF' : '—'}</span>
          <span role="cell" data-label="Documento" className="ax-mono">{customer.document_masked || '—'}</span>
          <span role="cell" data-label="Cidade/UF">{customer.city ? `${customer.city}${customer.state ? '/' + customer.state : ''}` : '—'}</span>
          <span role="cell" data-label="SAX"><SaxState customer={customer} syncing={syncing}/></span>
          <span role="cell"><AdminCustomerConsents id={customer.id} name={customer.name}/>{customer.certified && !customer.sax_client_id && customer.sax_error
            ? <button type="button" className="aw-button aw-secondary ax-small" disabled={!connected || sending !== null} onClick={() => retry(customer)}><RefreshCw size={14} aria-hidden="true"/>{sending === customer.id ? 'Procurando…' : 'Tentar de novo'}</button> : null}</span>
        </div>)}</div>
      </div> : <div className="aw-empty"><Users size={32} aria-hidden="true"/><h2>{search ? 'Nenhum cliente encontrado.' : tier === 'certificado' ? 'Nenhum cadastro certificado ainda.' : 'Aguardando o primeiro cadastro.'}</h2><p>{search ? 'Tente outro nome, e-mail ou documento.' : 'As contas criadas no site aparecerão aqui.'}</p></div>}
      <div className="ax-pager"><span>{data ? `${data.total} cliente${data.total === 1 ? '' : 's'}` : ''}</span>
        <button type="button" className="aw-button aw-secondary ax-small" disabled={offset === 0 || loading} onClick={() => setOffset(Math.max(0, offset - 50))}>Anteriores</button>
        <button type="button" className="aw-button aw-secondary ax-small" disabled={!data || offset + 50 >= data.total || loading} onClick={() => setOffset(offset + 50)}>Próximos</button>
      </div>
    </>}
  </section>;
}
