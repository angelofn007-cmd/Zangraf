'use client';
import {useCallback, useEffect, useLayoutEffect, useRef, useState} from 'react';
import {AlertTriangle, CheckCircle2, ClipboardList, ExternalLink, FileSearch, Pencil, Plug, Plus, RefreshCw, Ruler, Search, ShieldAlert, Trash2, Type, X} from 'lucide-react';
import {ProductSaxCodes} from './admin-sax-codes';
import {canCheck, codeCount, isBook, mapStatuses, matchesFilters, NO_FILTERS, productGroup, productSize, type MapFilters, type MapStatus} from '@/lib/product-map-view';
import type {ProductLike, SaxSlot} from '@/lib/sax-codes.mjs';
import {adminApi, Card, Chips, dateTime, money, PaperFeed, Pill, PrinterLoader} from './admin-ui';
import {isProductionStatus, PRODUCTION_LABELS, PRODUCTION_STATUSES, type ProductionStatus} from '@/lib/production-status';

// ---------- Tipos das respostas ----------
export type ProducaoStatus = {
  configured: boolean; host?: string; secure?: boolean; mode?: 'token' | 'login'; modeLabel?: string; tokenLooksValid?: boolean;
  reachable?: boolean; authenticated?: boolean; latencyMs?: number; error?: string | null;
  perfil?: {nome: string; ativo: boolean; integracao_api: boolean; diagramacao: boolean; perfis: string[]} | null;
  webhook: {configured: boolean; path: string}; defaultClient: number | null;
  ftp?: {configured: boolean; host?: string; port?: number; security?: string; folder?: string; tipo?: string; register?: boolean}; autoDelivery?: boolean;
};
type Dim = {largura: number; altura: number; largura_total: number; altura_total: number} | null;
type Check = {ok: boolean; issues: string[]; site: string; sax: string} | null;
type MapRow = {
  siteProductId: string; laminaCodigo: number | null; capaCodigo: number | null; estojoCodigo: number | null; laminaQuantidade: 'por_lamina' | 'por_album';
  snapshot: {lamina?: {codigo: number; descricao: string; dimensoes: Dim} | null; capa?: {codigo: number; descricao: string; dimensoes: Dim} | null; estojo?: {codigo: number; descricao: string} | null; checks?: {lamina: Check; capa: Check}; capaCombina?: boolean | null} | null;
  checkedAt: string | null; slots?: SaxSlot[];
};
type SiteProduct = {id: string; name: string; kind: string; size: string | null; active: boolean; hasModel: boolean; stocks: string[]; detail?: ProductLike};
type SaxProduct = {codigo: number; descricao: string; tipo: string; ativo: boolean; dimensoes: Dim; disposicao?: string | null};
type Os = {os: number; pedido_id: number | null; status: number; status_descricao: string; situacao: string; cliente: {codigo: number; nome: string}; contrato: string | null; observacoes: string | null; data_cadastro: string; previsao_entrega: string | null; total_geral: number; produtos: {codigo: number; descricao: string; quantidade: number; op: string | number | null}[]};
type Diagramacao = {id: number; situacao: string; fotos_faltando: number; item: number; item_capa: number | null; aprovacao: string; laminas: string[]; mensagem: string | null; link?: string | null; link_validade?: string | null};
type Fonte = {codigo: string; familia: string; estilo: string; nome: string; formato: string; tamanho: number; so_gerar: boolean};
type LogRow = {id: string; at: string; action: string; target: string | null; ok: boolean; status: number | null; message: string | null};
type Notify = {onNotice: (message: string) => void; onError: (message: string) => void};

const SITUACOES: Record<string, string> = {AGUARDANDO_FOTOS: 'Aguardando fotos', GERANDO: 'Gerando lâminas', AGUARDANDO_APROVACAO: 'Aguardando aprovação', APROVADO: 'Aprovado', CONCLUIDO: 'Concluído', ERRO: 'Erro', ALTERACAO: 'Alteração pedida'};
const situacaoTone = (s: string) => s === 'ERRO' ? 'error' : s === 'ALTERACAO' || s === 'AGUARDANDO_APROVACAO' ? 'warn' : s === 'APROVADO' || s === 'CONCLUIDO' ? 'ok' : 'info';
const brl = (value: number) => value.toLocaleString('pt-BR', {style: 'currency', currency: 'BRL'});
const dimText = (d: Dim) => d ? `${d.largura} × ${d.altura} mm` : 'sem dimensão';

// ---------- Cartão de conexão ----------
export function ProducaoStatusCard({status, loading, onRefresh}: {status: ProducaoStatus | null; loading: boolean; onRefresh: () => void}) {
  return <section className="aw-panel ax-card ax-status" aria-labelledby="ax-status-title">
    <div className="aw-panel-heading">
      <div><h2 id="ax-status-title"><Plug size={18} aria-hidden="true"/> Conexão com a produção</h2></div>
      <button type="button" className="ax-act" onClick={onRefresh} disabled={loading}><RefreshCw size={14} aria-hidden="true"/>Testar de novo</button>
    </div>
    {loading && !status ? <PrinterLoader label="Testando a conexão…" compact/> : status && <div className="ax-status-grid">
      {loading && <PaperFeed label="Testando a conexão"/>}
      <div className={'ax-status-light ' + (!status.configured ? 'off' : status.authenticated ? 'ok' : status.reachable ? 'warn' : 'error')} aria-hidden="true"/>
      <div className="ax-status-main">
        <strong>{!status.configured ? 'Produção não conectada' : status.authenticated ? 'Conectada' : status.reachable ? 'Servidor respondeu, mas a credencial falhou' : 'Sem resposta do servidor'}</strong>
        <small>{!status.configured ? 'Defina PRODUCAO_API_URL e PRODUCAO_API_TOKEN (ou PRODUCAO_API_EMAIL + PRODUCAO_API_SENHA) no ambiente.' : status.error ?? `${status.host} · ${status.latencyMs} ms`}</small>
      </div>
      <details className="ax-tech"><summary>Detalhes da conexão</summary><dl className="ax-facts">
        {status.configured && <><div><dt>Servidor</dt><dd>{status.host} {status.secure ? <Pill tone="ok">HTTPS</Pill> : <Pill tone="warn" title="O token trafega sem criptografia. Peça à produção um endereço https.">HTTP sem criptografia</Pill>}</dd></div>
          <div><dt>Acesso</dt><dd>{status.modeLabel}{status.tokenLooksValid === false && <> <Pill tone="warn">o token deveria começar com zgf_</Pill></>}</dd></div></>}
        {status.perfil && <div><dt>Usuário</dt><dd>{status.perfil.nome} · {status.perfil.integracao_api ? 'Integração API ✓' : 'sem Integração API'} · {status.perfil.diagramacao ? 'Diagramação ✓' : 'sem Diagramação'}</dd></div>}
        <div><dt>FTP dos JPGs</dt><dd>{status.ftp?.configured ? <><Pill tone="ok">configurado</Pill> <code>{status.ftp.host}:{status.ftp.port}</code> · pasta <code>{status.ftp.folder}</code>{status.ftp.security === 'nenhuma' ? <> · <Pill tone="warn">sem criptografia</Pill></> : null}</> : <><Pill>desligado</Pill><small className="ax-config-hint">Falta PRODUCAO_FTP_HOST, PRODUCAO_FTP_USUARIO e PRODUCAO_FTP_SENHA</small></>}</dd></div>
        <div><dt>Envio automático</dt><dd>{status.autoDelivery === false
          ? <><Pill>pelo botão do pedido</Pill><small className="ax-config-hint">Depois do pagamento integral ou com autorização de um administrador</small></>
          : <><Pill tone="ok">ao confirmar o pagamento</Pill><small className="ax-config-hint">Sem pagamento integral, só pelo botão do pedido, com autorização</small></>}</dd></div>
        <div><dt>Avisos (webhook)</dt><dd>{status.webhook.configured ? <><Pill tone="ok">ativo</Pill> <code>{status.webhook.path}</code></> : <><Pill>desligado</Pill><small className="ax-config-hint">Falta PRODUCAO_WEBHOOK_SECRET</small></>}</dd></div>
        <div><dt>Cliente padrão da OS</dt><dd>{status.defaultClient ? '#' + status.defaultClient : 'nenhum'}</dd></div>
      </dl></details>
      {status.configured && !status.secure && <p className="ax-warning" role="note"><ShieldAlert size={16} aria-hidden="true"/>O endereço da produção usa http://: o token e os dados dos clientes viajam sem criptografia. Prefira https assim que a produção oferecer.</p>}
    </div>}
  </section>;
}

// ---------- Mapa de produtos ----------
function SaxProductFinder({onPick}: {onPick: (product: SaxProduct, as: 'laminaCodigo' | 'capaCodigo' | 'estojoCodigo') => void}) {
  const [tipo, setTipo] = useState('foto');
  const [busca, setBusca] = useState('');
  const [result, setResult] = useState<SaxProduct[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  async function search() {
    setLoading(true); setError('');
    try { setResult((await adminApi<{produtos: SaxProduct[]}>(`producao/produtos?tipo=${tipo}&busca=${encodeURIComponent(busca.trim())}`)).produtos); }
    catch (e) { setError((e as Error).message); setResult(null); }
    finally { setLoading(false); }
  }
  const as = tipo === 'encadernacao' ? 'capaCodigo' : tipo === 'estojo' ? 'estojoCodigo' : 'laminaCodigo';
  return <div className="ax-finder">
    {/* Dentro do formulário da associação: sem <form> aninhado, Enter busca. */}
    <div className="ax-inline-form" role="search">
      <label>Tipo no SAX<select value={tipo} onChange={e => setTipo(e.target.value)}><option value="foto">Foto (lâmina)</option><option value="encadernacao">Encadernação (capa)</option><option value="estojo">Estojo</option><option value="outros">Outros</option></select></label>
      <label className="grow">Procurar<input value={busca} onChange={e => setBusca(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); search(); } }} placeholder="Ex.: 30X30, REVISTA, código"/></label>
      <button type="button" className="aw-button ax-small" disabled={loading} onClick={search}><Search size={14} aria-hidden="true"/>{loading ? 'Buscando…' : 'Buscar no SAX'}</button>
    </div>
    {loading && <PaperFeed label="Buscando produtos"/>}
    {error && <p className="ax-inline-error" role="alert">{error}</p>}
    {result && (result.length ? <ul className="ax-results ax-fan">{result.slice(0, 40).map((p, i) => <li key={p.codigo} style={{'--i': Math.min(i, 12)} as React.CSSProperties}>
      <div><strong>#{p.codigo} · {p.descricao}</strong><small>{p.tipo} · {dimText(p.dimensoes)}{p.disposicao ? ' · ' + p.disposicao : ''}{p.ativo ? '' : ' · inativo'}</small></div>
      <button type="button" className="aw-button aw-secondary ax-small" onClick={() => onPick(p, as)}>Usar como {as === 'capaCodigo' ? 'capa' : as === 'estojoCodigo' ? 'estojo' : 'lâmina'}</button>
    </li>)}</ul> : <p className="ax-note">Nenhum produto encontrado.</p>)}
  </div>;
}

function MapEditor({product, stockKey, map, onSaved, onCancel, notify, connected}: {product: SiteProduct; stockKey: string; map: MapRow | undefined; onSaved: (map: MapRow) => void; onCancel: () => void; notify: Notify; connected: boolean}) {
  const [form, setForm] = useState({laminaCodigo: map?.laminaCodigo ? String(map.laminaCodigo) : '', capaCodigo: map?.capaCodigo ? String(map.capaCodigo) : '', estojoCodigo: map?.estojoCodigo ? String(map.estojoCodigo) : '', laminaQuantidade: map?.laminaQuantidade ?? 'por_lamina'});
  const [saving, setSaving] = useState(false);
  async function save(event: React.FormEvent) {
    event.preventDefault(); setSaving(true);
    try {
      const result = await adminApi<{map: MapRow}>('producao/mapa', {method: 'PUT', body: JSON.stringify({siteProductId: stockKey, ...form})});
      let saved = result.map;
      if (connected) {
        try { saved = (await adminApi<{map: MapRow}>('producao/mapa/conferir', {method: 'POST', body: JSON.stringify({siteProductId: stockKey})})).map; }
        catch (e) { notify.onError('Códigos salvos, mas a conferência de medidas falhou: ' + (e as Error).message); }
      }
      onSaved(saved); notify.onNotice('Códigos salvos.');
    } catch (e) { notify.onError((e as Error).message); }
    finally { setSaving(false); }
  }
  return <form className="ax-map-editor" onSubmit={save} aria-label={`Códigos do SAX para ${product.name}`}>
    <div className="ax-map-fields">
      <label>Lâmina (código){' '}<input inputMode="numeric" required pattern="\d+" value={form.laminaCodigo} onChange={e => setForm({...form, laminaCodigo: e.target.value})}/></label>
      {product.kind !== 'case' && product.kind !== 'accessory' && <label>Capa (código)<input inputMode="numeric" pattern="\d*" value={form.capaCodigo} onChange={e => setForm({...form, capaCodigo: e.target.value})}/></label>}
      <label>Estojo (opcional)<input inputMode="numeric" pattern="\d*" value={form.estojoCodigo} onChange={e => setForm({...form, estojoCodigo: e.target.value})}/></label>
      {product.kind !== 'case' && product.kind !== 'accessory' && <label>Quantidade da lâmina<select value={form.laminaQuantidade} onChange={e => setForm({...form, laminaQuantidade: e.target.value as MapRow['laminaQuantidade']})}><option value="por_lamina">Lâminas × álbuns</option><option value="por_album">1 por álbum</option></select></label>}
    </div>
    {connected && <SaxProductFinder onPick={(p, as) => setForm(f => ({...f, [as]: String(p.codigo)}))}/>}
    <div className="ax-row-end"><button type="button" className="aw-button aw-secondary ax-small" onClick={onCancel}>Cancelar</button><button className="aw-button ax-small" disabled={saving}>{saving ? 'Salvando…' : connected ? 'Salvar e conferir medidas' : 'Salvar'}</button></div>
  </form>;
}

/** Álbum (ou estojo) desenhado na proporção real. Decorativo: nome e situação estão em texto. */
function AlbumDrawing({size, group, scale}: {size: {w: number; h: number} | null; group: string; scale: number}) {
  const {w, h} = size ?? {w: 24, h: 24};
  return <span className="ax-book" data-material={group} aria-hidden="true" style={{'--w': `${Math.round(Math.min(w, 60) * scale)}px`, '--h': `${Math.round(Math.min(h, 60) * scale)}px`} as React.CSSProperties}><i/><b/></span>;
}

const STATUS_META: Record<MapStatus, {label: string; tone: 'ok' | 'warn' | 'error' | 'info'}> = {
  pronto: {label: 'Pronto', tone: 'ok'}, falta: {label: 'Falta código', tone: 'error'},
  alerta: {label: 'Com alerta', tone: 'warn'}, conferir: {label: 'A conferir', tone: 'info'},
};
const STATUS_ORDER: MapStatus[] = ['falta', 'alerta', 'conferir', 'pronto'];
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Um tracinho por código, como as folhas na lateral do álbum: cheio = preenchido, vazado = em branco. */
function CodeLeaves({map}: {map: MapRow | undefined}) {
  const {total, blank} = codeCount(map);
  const leaves = map?.slots?.length ? map.slots.map(s => ({on: !!s.codigo, title: `${s.rotulo}: ${s.codigo ?? 'em branco'}`})) : Array.from({length: total}, () => ({on: !blank, title: ''}));
  return <div className="ax-leaves-row">
    <span className="ax-leaves" aria-hidden="true">{leaves.map((leaf, i) => <i key={i} className={leaf.on ? 'on' : ''} title={leaf.title || undefined} style={{'--i': i} as React.CSSProperties}/>)}</span>
    <small>{map ? (blank ? `${plural(blank, 'código', 'códigos')} em branco` : plural(total, 'código', 'códigos')) : 'Sem código'}</small>
  </div>;
}

/** Peças do produto, com a cor da conferência de medidas. */
function MapParts({map, kind}: {map: MapRow; kind: string}) {
  const count = (parte: SaxSlot['parte']) => map.slots?.filter(s => s.parte === parte).length ?? 0;
  const part = (label: string, title: string | undefined, check: Check | undefined) => {
    const text = check ? (check.ok ? `Site ${check.site} · SAX ${check.sax}` : check.issues.join(' ')) : title;
    return <Pill tone={check ? (check.ok ? 'ok' : 'warn') : 'muted'} title={text}>{label}{check && (check.ok ? <><CheckCircle2 size={12} aria-hidden="true"/><span className="ax-sr">medida certa</span></> : <><AlertTriangle size={12} aria-hidden="true"/><span className="ax-sr">medida com alerta</span></>)}</Pill>;
  };
  const checks = map.snapshot?.checks;
  const laminas = count('lamina'), capas = count('capa');
  return <>
    {map.slots?.length ? <>
      {laminas > 0 && part(plural(laminas, 'lâmina', 'lâminas'), map.snapshot?.lamina?.descricao, checks?.lamina)}
      {capas > 0 && part(plural(capas, 'capa', 'capas'), map.snapshot?.capa?.descricao, checks?.capa)}
    </> : <>
      {map.laminaCodigo && part(`${isBook(kind) ? 'Lâmina' : 'Código'} ${map.laminaCodigo}`, map.snapshot?.lamina?.descricao, checks?.lamina)}
      {map.capaCodigo && part(`Capa ${map.capaCodigo}`, map.snapshot?.capa?.descricao, checks?.capa)}
      {map.estojoCodigo && part(`Estojo ${map.estojoCodigo}`, map.snapshot?.estojo?.descricao, undefined)}
    </>}
    {map.snapshot?.capaCombina === false && <Pill tone="warn">Capa não combina com a lâmina</Pill>}
  </>;
}

/** Quando o filtro muda, cada cartão desliza do lugar antigo para o novo. */
function useSlidingCards(list: React.RefObject<HTMLDivElement | null>, order: string) {
  const places = useRef(new Map<string, [number, number]>());
  useLayoutEffect(() => {
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const next = new Map<string, [number, number]>();
    for (const card of list.current?.querySelectorAll<HTMLElement>('[data-card]') ?? []) {
      const key = card.dataset.card!, now: [number, number] = [card.offsetLeft, card.offsetTop], old = places.current.get(key);
      next.set(key, now);
      if (old && !calm && (old[0] !== now[0] || old[1] !== now[1])) card.animate([{transform: `translate(${old[0] - now[0]}px,${old[1] - now[1]}px)`}, {transform: 'none'}], {duration: 320, easing: 'cubic-bezier(.2,.8,.2,1)'});
    }
    places.current = next;
  }, [list, order]);
}

function ProductMapping({connected, notify}: {connected: boolean; notify: Notify}) {
  const [products, setProducts] = useState<SiteProduct[] | null>(null);
  const [maps, setMaps] = useState<MapRow[]>([]);
  const [editing, setEditing] = useState<string | null>(null);
  const [checking, setChecking] = useState<string | null>(null);
  const [batch, setBatch] = useState<{done: number; total: number} | null>(null);
  const [filters, setFilters] = useState<MapFilters>(NO_FILTERS);
  const stop = useRef(false);
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    adminApi<{products: SiteProduct[]; maps: MapRow[]}>('producao/mapa').then(d => { setProducts(d.products); setMaps(d.maps); }).catch(e => { setProducts([]); notify.onError(e.message); });
  }, [notify]);
  useEffect(() => { stop.current = false; return () => { stop.current = true; }; }, []);

  const rows = (products ?? []).flatMap(p => [{product: p, key: p.id, stock: null as string | null}, ...maps.filter(m => m.siteProductId.startsWith(p.id + '@')).map(m => ({product: p, key: m.siteProductId, stock: m.siteProductId.split('@')[1] as string | null}))]).map(row => {
    const map = maps.find(m => m.siteProductId === row.key), size = productSize(row.product);
    const codes = [map?.laminaCodigo, map?.capaCodigo, map?.estojoCodigo, ...(map?.slots ?? []).map(s => s.codigo)].filter(Boolean).join(' ');
    return {...row, map, dims: size, id: row.key, name: row.product.name, size: size?.label ?? null, group: productGroup(row.product), codes, statuses: mapStatuses(row.product.kind, map)};
  });
  // O cartão aberto continua na tela mesmo que deixe de combinar com o filtro.
  const visible = rows.filter(row => row.key === editing || matchesFilters(row, filters));
  useSlidingCards(list, visible.map(r => r.key).join('|') + editing);

  async function runCheck(key: string) {
    setChecking(key);
    try { const {map} = await adminApi<{map: MapRow}>('producao/mapa/conferir', {method: 'POST', body: JSON.stringify({siteProductId: key})}); setMaps(l => l.map(m => m.siteProductId === key ? {...m, ...map} : m)); return true; }
    catch (e) { notify.onError((e as Error).message); return false; }
    finally { setChecking(null); }
  }
  /** Um de cada vez, para não sobrecarregar o SAX; para no primeiro erro. */
  async function checkAll(keys: string[]) {
    stop.current = false;
    setBatch({done: 0, total: keys.length});
    let done = 0;
    for (const key of keys) {
      if (stop.current || !await runCheck(key)) break;
      setBatch({done: ++done, total: keys.length});
    }
    setBatch(null);
    if (done) notify.onNotice(`${plural(done, 'produto conferido', 'produtos conferidos')}.`);
  }
  async function remove(key: string) {
    if (!window.confirm('Remover os códigos deste produto? Pedidos com ele não poderão gerar OS até você preencher de novo.')) return;
    try { await adminApi('producao/mapa', {method: 'DELETE', body: JSON.stringify({siteProductId: key})}); setMaps(l => l.filter(m => m.siteProductId !== key)); setEditing(e => e === key ? null : e); notify.onNotice('Códigos removidos.'); }
    catch (e) { notify.onError((e as Error).message); }
  }
  if (!products) return <PrinterLoader label="Carregando produtos…"/>;

  const set = (patch: Partial<MapFilters>) => setFilters(f => ({...f, ...patch}));
  const toggle = <K extends 'status' | 'size' | 'group'>(key: K, value: MapFilters[K]) => set({[key]: filters[key] === value ? null : value} as Partial<MapFilters>);
  const countBy = (key: 'status' | 'size' | 'group', test: (row: typeof rows[number]) => boolean) => rows.filter(r => matchesFilters(r, filters, key) && test(r)).length;
  const sizes = [...new Map(rows.filter(r => r.dims).map(r => [r.size!, r.dims!])).values()].sort((a, b) => a.w * a.h - b.w * b.h || a.w - b.w);
  const groups = [...new Set(rows.map(r => r.group))].sort((a, b) => a.localeCompare(b, 'pt-BR', {numeric: true}));
  const filtering = !!(filters.status || filters.size || filters.group || filters.search.trim());
  const toCheck = visible.filter(r => r.statuses.includes('conferir')).map(r => r.key);
  const draft = editing?.includes('@') && !rows.some(r => r.key === editing) ? products.find(p => p.id === editing.split('@')[0]) : undefined;

  return <div className="ax-map">
    <div className="ax-map-status" role="group" aria-label="Situação">
      {STATUS_ORDER.map(status => { const n = countBy('status', r => r.statuses.includes(status)); return <button type="button" key={status} className={STATUS_META[status].tone} aria-pressed={filters.status === status} onClick={() => toggle('status', status)}><strong key={n}>{n}</strong><span>{STATUS_META[status].label}</span></button>; })}
    </div>
    {sizes.length > 1 && <div className="ax-shelf" role="group" aria-label="Tamanho">
      {sizes.map((s, i) => { const n = countBy('size', r => r.size === s.label); return <button type="button" key={s.label} aria-pressed={filters.size === s.label} className={n ? '' : 'none'} onClick={() => toggle('size', s.label)} style={{'--i': i} as React.CSSProperties}>
        <AlbumDrawing size={s} group="" scale={1.9}/><span>{s.label}<span className="ax-sr"> centímetros</span>{filters.size === s.label && <> <small>{n}<span className="ax-sr"> produtos</span></small></>}</span>
      </button>; })}
    </div>}
    <div className="ax-map-bar">
      <div className="ax-chips" role="group" aria-label="Material">
        <button type="button" aria-pressed={!filters.group} className={!filters.group ? 'on' : ''} onClick={() => set({group: null})}>Todos{!filters.group && <small>{countBy('group', () => true)}</small>}</button>
        {groups.map(group => <button type="button" key={group} aria-pressed={filters.group === group} className={filters.group === group ? 'on' : ''} onClick={() => toggle('group', group)}>{group}{filters.group === group && <small>{countBy('group', r => r.group === group)}</small>}</button>)}
      </div>
      <label className="aw-search ax-search"><Search size={17} aria-hidden="true"/><span className="ax-sr">Buscar produto ou código</span><input type="search" placeholder="Produto ou código" value={filters.search} onChange={e => set({search: e.target.value})}/></label>
    </div>
    <div className="ax-map-count">
      <span role="status">{plural(visible.length, 'produto', 'produtos')}</span>
      {filtering && <button type="button" className="ax-act ax-map-clear" onClick={() => setFilters(NO_FILTERS)}><X size={13} aria-hidden="true"/>Limpar filtros</button>}
      {connected && (batch
        ? <button type="button" className="aw-button aw-secondary ax-small ax-map-all" onClick={() => { stop.current = true; }}>Parar ({batch.done} de {batch.total})</button>
        : toCheck.length > 0 && <button type="button" className="aw-button ax-small ax-map-all" disabled={checking !== null} onClick={() => checkAll(toCheck)}><Ruler size={14} aria-hidden="true"/>Conferir {plural(toCheck.length, 'produto', 'produtos')}</button>)}
    </div>
    <div className="ax-map-list" ref={list}>
      {draft && editing && <article className="ax-map-card open" data-card={editing}><div className="ax-map-head"><AlbumDrawing size={productSize(draft)} group={productGroup(draft)} scale={1.7}/><div className="ax-map-info"><h3>{draft.name}<span className="ax-stock"> @ {editing.split('@')[1]}</span></h3></div></div>
        <MapEditor product={draft} stockKey={editing} map={undefined} connected={connected} notify={notify} onCancel={() => setEditing(null)} onSaved={saved => { setMaps(l => [...l, saved]); setEditing(null); }}/></article>}
      {visible.map(({product, key, stock, map, dims, group, statuses}, i) => {
        const open = editing === key, busy = checking === key;
        const name = product.name + (stock ? ` @ ${stock}` : '');
        const issues = [...new Set([map?.snapshot?.checks?.lamina, map?.snapshot?.checks?.capa].flatMap(c => c && !c.ok ? c.issues : []))];
        const gramaturas = !stock && !map?.slots?.length ? product.stocks.filter(s => !maps.some(m => m.siteProductId === product.id + '@' + s)) : [];
        return <article className={'ax-map-card' + (open ? ' open' : '') + (busy ? ' checking' : '')} key={key} data-card={key} style={{'--i': Math.min(i, 14)} as React.CSSProperties}>
          <div className="ax-map-head">
            <span className="ax-map-stage"><AlbumDrawing size={dims} group={group} scale={1.7}/></span>
            <div className="ax-map-info">
              <h3>{product.name}{stock && <span className="ax-stock"> @ {stock}</span>}</h3>
              <CodeLeaves map={map}/>
              <div className="ax-map-pills">
                {map && <MapParts map={map} kind={product.kind}/>}
                {statuses.includes('conferir') && <Pill tone="info">A conferir</Pill>}
                {isBook(product.kind) && !product.hasModel && !issues.length && <Pill tone="warn">Sem modelo de impressão</Pill>}
                {!product.active && <Pill>Inativo</Pill>}
              </div>
            </div>
          </div>
          {issues.length > 0 && <ul className="ax-issues">{issues.map((issue, n) => <li key={n}><AlertTriangle size={13} aria-hidden="true"/>{issue}</li>)}</ul>}
          <div className="ax-map-actions">
            <button type="button" className="ax-act ax-map-edit" onClick={() => setEditing(open ? null : key)} aria-expanded={open} aria-label={`${open ? 'Fechar' : map ? 'Editar códigos' : 'Adicionar códigos'}: ${name}`}>{open ? <X size={14} aria-hidden="true"/> : map ? <Pencil size={14} aria-hidden="true"/> : <Plus size={14} aria-hidden="true"/>}{open ? 'Fechar' : map ? 'Editar códigos' : 'Adicionar códigos'}</button>
            {gramaturas.length > 0 && <select aria-label={`Adicionar gramatura: ${name}`} value="" onChange={e => { if (e.target.value) setEditing(product.id + '@' + e.target.value); }}><option value="">+ gramatura</option>{gramaturas.map(s => <option key={s} value={s}>{s}</option>)}</select>}
            {canCheck(product.kind, map) && connected && <button type="button" className="ax-map-icon" disabled={checking !== null || !!batch} onClick={() => runCheck(key)} aria-label={`Conferir medidas: ${name}`} title={map?.checkedAt ? `Conferir medidas (última vez: ${dateTime(map.checkedAt)})` : 'Conferir medidas'}><Ruler size={16} aria-hidden="true"/></button>}
            {map && <button type="button" className="ax-map-icon danger" onClick={() => remove(key)} aria-label={`Remover códigos: ${name}`} title="Remover códigos"><Trash2 size={16} aria-hidden="true"/></button>}
          </div>
          {open && (map?.slots?.length ? <div className="ax-map-editor"><ProductSaxCodes productId={key} product={product.detail ?? {id: key}} onSaved={slots => setMaps(l => l.map(m => m.siteProductId === key ? mergeSavedSlots(m, slots) : m))}/></div>
           : <MapEditor product={product} stockKey={key} map={map} connected={connected} notify={notify} onCancel={() => setEditing(null)} onSaved={saved => { setMaps(l => [...l.filter(m => m.siteProductId !== saved.siteProductId), saved]); setEditing(null); }}/>)}
        </article>;
      })}
    </div>
    {!visible.length && !draft && <div className="aw-empty"><p>Nenhum produto com esses filtros.</p></div>}
  </div>;
}

/** Depois de salvar códigos, a conferência antiga só vale se lâmina, capa e estojo continuam os mesmos (igual ao servidor). */
function mergeSavedSlots(map: MapRow, slots: SaxSlot[]): MapRow {
  const first = (parte: SaxSlot['parte']) => slots.find(s => s.parte === parte)?.codigo ?? null;
  const capas = slots.filter(s => s.parte === 'capa');
  const laminaCodigo = first('lamina'), capaCodigo = capas.length === 1 ? capas[0].codigo : capas.find(s => s.codigo)?.codigo ?? null;
  if (slots.some(s => s.parte === 'componente')) return {...map, slots}; // estojo e acessório não têm medida para conferir
  const same = laminaCodigo === map.laminaCodigo && capaCodigo === map.capaCodigo;
  return {...map, laminaCodigo, capaCodigo, slots, ...(same ? {} : {snapshot: null, checkedAt: null})};
}

// ---------- OS ----------
function OsLookup({notify}: {notify: Notify}) {
  const [codigo, setCodigo] = useState('');
  const [os, setOs] = useState<{os: Os; siteOrderId: string | null} | null>(null);
  const [loading, setLoading] = useState(false);
  async function search(event: React.FormEvent) {
    event.preventDefault(); if (!/^\d+$/.test(codigo.trim())) return;
    setLoading(true); setOs(null);
    try { setOs(await adminApi(`producao/os/${codigo.trim()}`)); } catch (e) { notify.onError((e as Error).message); } finally { setLoading(false); }
  }
  return <div>
    <form className="ax-inline-form" onSubmit={search}><label className="grow">Número da OS<input inputMode="numeric" pattern="\d+" required value={codigo} onChange={e => setCodigo(e.target.value)} placeholder="Ex.: 126800"/></label><button className="aw-button ax-small" disabled={loading}><FileSearch size={14} aria-hidden="true"/>{loading ? 'Consultando…' : 'Consultar OS'}</button></form>
    {loading && <PrinterLoader label="Consultando a OS no SAX…" compact/>}
    {os && <div className="ax-os ax-pop">
      <div className="ax-os-head"><div><span className="ax-eyebrow">ORDEM DE SERVIÇO</span><strong>#{os.os.os}</strong></div><Pill tone="info">{os.os.status_descricao || `Status ${os.os.status}`} · {os.os.situacao}</Pill></div>
      <dl className="ax-facts">
        <div><dt>Cliente</dt><dd>#{os.os.cliente.codigo} · {os.os.cliente.nome}</dd></div>
        <div><dt>Contrato</dt><dd>{os.os.contrato || '—'}</dd></div>
        <div><dt>Cadastro</dt><dd>{os.os.data_cadastro}</dd></div>
        <div><dt>Previsão</dt><dd>{os.os.previsao_entrega || 'a definir pela produção'}</dd></div>
        <div><dt>Pedido do site</dt><dd>{os.siteOrderId ? '#' + os.siteOrderId.slice(0, 8) : 'não veio do site'}</dd></div>
        <div><dt>Total</dt><dd>{brl(os.os.total_geral)}</dd></div>
      </dl>
      <ul className="ax-results">{os.os.produtos.map((p, i) => <li key={i}><div><strong>{p.quantidade} × {p.descricao}</strong><small>#{p.codigo}{p.op ? ' · OP ' + p.op : ' · sem OP ainda'}</small></div></li>)}</ul>
      {os.os.observacoes && <p className="ax-note">{os.os.observacoes}</p>}
    </div>}
  </div>;
}

// ---------- Diagramação ----------
function DiagramacaoView({album, notify, onChange}: {album: Diagramacao; notify: Notify; onChange: (album: Diagramacao) => void}) {
  const [busy, setBusy] = useState<string | null>(null);
  const [zoom, setZoom] = useState<string | null>(null);
  async function act(action: 'aprovar' | 'finalizar') {
    if (!window.confirm(action === 'aprovar' ? 'Aprovar este álbum? As lâminas seguem para publicação na produção.' : 'Pedir a finalização do item? Ela acontece quando todos os álbuns do item forem publicados.')) return;
    setBusy(action);
    try {
      await adminApi(`producao/diagramacao/${album.id}/${action}`, {method: 'POST', body: '{}'});
      notify.onNotice(action === 'aprovar' ? 'Álbum aprovado.' : 'Finalização pedida.');
      onChange((await adminApi<{diagramacao: Diagramacao}>(`producao/diagramacao/${album.id}`)).diagramacao);
    } catch (e) { notify.onError((e as Error).message); } finally { setBusy(null); }
  }
  const sheets = album.laminas?.length ? album.laminas : [];
  return <div className="ax-album ax-pop">
    <div className="ax-os-head"><div><span className="ax-eyebrow">ÁLBUM #{album.id} · ITEM {album.item}{album.item_capa ? ' · CAPA ' + album.item_capa : ''}</span><strong>{SITUACOES[album.situacao] ?? album.situacao}</strong></div><Pill tone={situacaoTone(album.situacao)}>{album.aprovacao === 'AUTOMATICA' ? 'Aprovação automática' : 'Aprovação manual'}</Pill></div>
    {album.situacao === 'AGUARDANDO_FOTOS' && <p className="ax-note">Faltam {album.fotos_faltando} foto(s) no FTP da produção.</p>}
    {album.situacao === 'GERANDO' && <PaperFeed label="Gerando lâminas"/>}
    {album.mensagem && <p className={album.situacao === 'ERRO' ? 'ax-inline-error' : 'ax-note'}>{album.mensagem}</p>}
    {sheets.length > 0 && <div className="ax-previews ax-fan">{sheets.map((file, i) => <button type="button" key={file} style={{'--i': Math.min(i, 14)} as React.CSSProperties} onClick={() => setZoom(file)} aria-label={`Ampliar ${file}`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={`/api/admin/producao/diagramacao/${album.id}/laminas/${encodeURIComponent(file)}?lado=400`} alt={`Prévia ${file}`} loading="lazy"/>
      <span>{file.replace(/\.jpg$/i, '')}</span>
    </button>)}</div>}
    <div className="ax-row-end">
      {album.link && <a className="aw-button aw-secondary ax-small" href={album.link} target="_blank" rel="noopener noreferrer"><ExternalLink size={14} aria-hidden="true"/>Link de validação{album.link_validade ? ` (até ${new Date(album.link_validade).toLocaleDateString('pt-BR')})` : ''}</a>}
      <button type="button" className="aw-button aw-secondary ax-small" disabled={busy !== null} onClick={() => act('finalizar')}>{busy === 'finalizar' ? 'Enviando…' : 'Finalizar item'}</button>
      <button type="button" className="aw-button ax-small" disabled={busy !== null || album.situacao !== 'AGUARDANDO_APROVACAO'} onClick={() => act('aprovar')}><CheckCircle2 size={14} aria-hidden="true"/>{busy === 'aprovar' ? 'Aprovando…' : 'Aprovar álbum'}</button>
    </div>
    {zoom && <div className="ax-lightbox" role="dialog" aria-modal="true" aria-label={`Prévia ${zoom}`} onClick={() => setZoom(null)} onKeyDown={e => { if (e.key === 'Escape') setZoom(null); }}>
      <button type="button" className="ax-lightbox-close" aria-label="Fechar prévia" autoFocus onClick={() => setZoom(null)}><X size={20}/></button>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={`/api/admin/producao/diagramacao/${album.id}/laminas/${encodeURIComponent(zoom)}?lado=1400`} alt={`Prévia ampliada ${zoom}`}/>
    </div>}
  </div>;
}

function DiagramacaoLookup({notify}: {notify: Notify}) {
  const [mode, setMode] = useState<'album' | 'item'>('album');
  const [value, setValue] = useState('');
  const [albums, setAlbums] = useState<Diagramacao[] | null>(null);
  const [loading, setLoading] = useState(false);
  async function search(event: React.FormEvent) {
    event.preventDefault(); if (!/^\d+$/.test(value.trim())) return;
    setLoading(true); setAlbums(null);
    try {
      setAlbums(mode === 'album' ? [(await adminApi<{diagramacao: Diagramacao}>(`producao/diagramacao/${value.trim()}`)).diagramacao] : (await adminApi<{albuns: Diagramacao[]}>(`producao/diagramacao/item/${value.trim()}`)).albuns);
    } catch (e) { notify.onError((e as Error).message); } finally { setLoading(false); }
  }
  return <div>
    <form className="ax-inline-form" onSubmit={search}>
      <Chips label="Procurar por" value={mode} onChange={setMode} options={[{value: 'album', label: 'Álbum'}, {value: 'item', label: 'Item da OS'}]}/>
      <label className="grow">{mode === 'album' ? 'Número do álbum' : 'Número do item (id_item)'}<input inputMode="numeric" pattern="\d+" required value={value} onChange={e => setValue(e.target.value)}/></label>
      <button className="aw-button ax-small" disabled={loading}><Search size={14} aria-hidden="true"/>{loading ? 'Buscando…' : 'Buscar'}</button>
    </form>
    {loading && <PrinterLoader label="Buscando o álbum na diagramação…" compact/>}
    {albums && (albums.length ? albums.map(album => <DiagramacaoView key={album.id} album={album} notify={notify} onChange={next => setAlbums(list => list?.map(a => a.id === next.id ? next : a) ?? null)}/>) : <p className="ax-note">Nenhum álbum neste item.</p>)}
  </div>;
}

// ---------- Fontes ----------
function Fontes({notify}: {notify: Notify}) {
  const [fontes, setFontes] = useState<Fonte[] | null>(null);
  const [missing, setMissing] = useState<{verificadas: number; faltam: {family: string; codigo: string}[]} | null>(null);
  const [loading, setLoading] = useState<string | null>(null);
  async function list() { setLoading('list'); try { setFontes((await adminApi<{fontes: Fonte[]}>('producao/fontes')).fontes); } catch (e) { notify.onError((e as Error).message); } finally { setLoading(null); } }
  async function verify() { setLoading('verify'); try { setMissing(await adminApi('producao/fontes/verificar', {method: 'POST', body: '{}'})); } catch (e) { notify.onError((e as Error).message); } finally { setLoading(null); } }
  return <div>
    <div className="ax-row-start"><button type="button" className="aw-button ax-small" disabled={loading !== null} onClick={verify}><Type size={14} aria-hidden="true"/>{loading === 'verify' ? 'Verificando…' : 'Verificar fontes do diagramador'}</button><button type="button" className="aw-button aw-secondary ax-small" disabled={loading !== null} onClick={list}>{loading === 'list' ? 'Carregando…' : 'Listar fontes do servidor'}</button></div>
    {loading && <PaperFeed label="Consultando fontes"/>}
    {missing && <p className={missing.faltam.length ? 'ax-warning' : 'ax-success'} role="status">{missing.faltam.length ? `${missing.faltam.length} de ${missing.verificadas} fontes faltam no servidor: ${missing.faltam.map(f => f.family || f.codigo.slice(0, 10)).join(', ')}.` : `As ${missing.verificadas} fontes do diagramador já estão no servidor.`}</p>}
    {fontes && <ul className="ax-results">{fontes.length ? fontes.map(f => <li key={f.codigo}><div><strong>{f.familia} · {f.estilo}</strong><small>{f.formato} · {(f.tamanho / 1024).toFixed(0)} KB · <span className="ax-mono">{f.codigo.slice(0, 12)}…</span></small></div>{f.so_gerar && <Pill>só para gerar</Pill>}</li>) : <li>Nenhuma fonte cadastrada.</li>}</ul>}
  </div>;
}

// ---------- Registro ----------
function Registro({notify}: {notify: Notify}) {
  const [data, setData] = useState<{log: LogRow[]; webhooks: {id: string; received_at: string; payload: Record<string, unknown>}[]} | null>(null);
  const load = useCallback(() => { adminApi<NonNullable<typeof data>>('producao/log').then(setData).catch(e => notify.onError(e.message)); }, [notify]);
  useEffect(load, [load]);
  if (!data) return <PrinterLoader label="Carregando registro…" compact/>;
  return <div className="ax-two">
    <div><h3 className="ax-h3">Chamadas à produção</h3>{data.log.length ? <ol className="ax-log">{data.log.map(row => <li key={row.id} className={row.ok ? 'ok' : 'error'}><span className="ax-log-dot" aria-hidden="true"/><div><strong>{row.action}{row.target ? ' · ' + row.target : ''}</strong><small>{dateTime(row.at)}{row.status ? ' · ' + row.status : ''}{row.message ? ' · ' + row.message : ''}</small></div></li>)}</ol> : <p className="ax-note">Nenhuma chamada registrada.</p>}</div>
    <div><h3 className="ax-h3">Avisos recebidos (webhook)</h3>{data.webhooks.length ? <ol className="ax-log">{data.webhooks.map(w => <li key={w.id} className="ok"><span className="ax-log-dot" aria-hidden="true"/><div><strong>{String(w.payload?.situacao ?? 'Aviso')}{w.payload?.os ? ' · OS ' + String(w.payload.os) : ''}</strong><small>{dateTime(w.received_at)}{w.payload?.localizador ? ' · rastreio ' + String(w.payload.localizador) : ''}</small></div></li>)}</ol> : <p className="ax-note">Nenhum aviso recebido ainda.</p>}
      <button type="button" className="aw-button aw-secondary ax-small" onClick={load}><RefreshCw size={14} aria-hidden="true"/>Atualizar</button></div>
  </div>;
}

// ---------- Aba Produção ----------
type Section = 'produtos' | 'os' | 'diagramacao' | 'fontes' | 'registro';
export function AdminProducao({status, statusLoading, onRefreshStatus, notify}: {status: ProducaoStatus | null; statusLoading: boolean; onRefreshStatus: () => void; notify: Notify}) {
  const [section, setSection] = useState<Section>('produtos');
  const connected = !!status?.configured && !!status.authenticated;
  return <>
    <ProducaoStatusCard status={status} loading={statusLoading} onRefresh={onRefreshStatus}/>
    <div className="ax-subnav"><Chips<Section> label="Seções da produção" value={section} onChange={setSection} options={[{value: 'produtos', label: 'Produtos ↔ SAX'}, {value: 'os', label: 'OS'}, {value: 'diagramacao', label: 'Diagramação'}, {value: 'fontes', label: 'Fontes'}, {value: 'registro', label: 'Registro'}]}/></div>
    {section === 'produtos' && <Card title={<><ClipboardList size={18} aria-hidden="true"/> Produtos do site ↔ SAX</>}><ProductMapping connected={connected} notify={notify}/></Card>}
    {section !== 'produtos' && section !== 'registro' && !status?.configured && <Card title="Produção não conectada"><p className="ax-note">Configure a integração para consultar {section === 'os' ? 'OS' : section === 'fontes' ? 'fontes' : 'a diagramação'}.</p></Card>}
    {section === 'os' && status?.configured && <Card title="Consultar OS"><OsLookup notify={notify}/></Card>}
    {section === 'diagramacao' && status?.configured && <Card title="Diagramação no servidor"><DiagramacaoLookup notify={notify}/></Card>}
    {section === 'fontes' && status?.configured && <Card title="Fontes"><Fontes notify={notify}/></Card>}
    {section === 'registro' && <Card title="Registro"><Registro notify={notify}/></Card>}
  </>;
}

// ---------- OS no pedido ----------
export type OrderSax = {
  sax_os: number | null; sax_pedido_id: number | null; sax_status: string | null; sax_synced_at: string | null; sax_error: string | null;
  production_status?: string | null; production_status_at?: string | null; sax_localizador?: string | null;
};
type SaxClient = {codigo: number; nome: string; cpf_cnpj?: string | null; cidade?: string | null; estado?: string | null; bloqueado?: boolean};

/** Bloco do pedido: OS no SAX, status vindo do webhook e o botão "Gerar OS". */
export function OrderSaxPanel({orderId, status, info, connected, notify, onUpdated}: {orderId: string; status: string; info: OrderSax | undefined; connected: boolean; notify: Notify; onUpdated: () => void}) {
  const [busy, setBusy] = useState(false);
  const [picker, setPicker] = useState(false);
  const [busca, setBusca] = useState('');
  const [clients, setClients] = useState<SaxClient[] | null>(null);
  async function generate(saxClientId?: number) {
    if (!window.confirm(info?.sax_os ? `Reenviar o pedido ao SAX? A chave de integração garante que a OS #${info.sax_os} não será duplicada.` : 'Gerar a OS deste pedido no SAX?')) return;
    setBusy(true);
    try {
      const result = await adminApi<{os: number; repetida: boolean; total_geral: number}>('producao/pedidos', {method: 'POST', body: JSON.stringify({orderId, ...(saxClientId ? {saxClientId} : {})})});
      notify.onNotice(result.repetida ? `OS #${result.os} já existia para este pedido.` : `OS #${result.os} gerada no SAX (${brl(result.total_geral)}).`);
      setPicker(false); onUpdated();
    } catch (e) {
      const error = e as Error & {status?: number};
      notify.onError(error.message);
      if (error.status === 409 && /cliente/i.test(error.message)) setPicker(true);
      onUpdated();
    } finally { setBusy(false); }
  }
  async function searchClients(event: React.FormEvent) {
    event.preventDefault();
    try { setClients((await adminApi<{clientes: SaxClient[]}>(`producao/sax-clientes?busca=${encodeURIComponent(busca.trim())}`)).clientes); } catch (e) { notify.onError((e as Error).message); }
  }
  // A OS só sai com o pagamento confirmado (o servidor também confere se os recebimentos cobrem o total).
  const blocked = !['paid', 'production', 'shipped'].includes(status);
  const production = isProductionStatus(info?.production_status) ? info.production_status : null;
  return <div className="ax-order-sax">
    <div className="ax-order-sax-head">
      <span className="ax-eyebrow">PRODUÇÃO (SAX)</span>
      {info?.sax_os ? <Pill tone="ok">OS #{info.sax_os}</Pill> : <Pill>Sem OS</Pill>}
      {production && <Pill tone={production === 'CANCELADO' ? 'error' : production === 'ENVIADO' ? 'ok' : 'info'} title={info?.sax_status ?? undefined}>{PRODUCTION_LABELS[production]}</Pill>}
      {!production && info?.sax_status && <Pill tone="info">{info.sax_status}</Pill>}
      {info?.sax_localizador && <Pill tone="muted" title="Código de rastreio">Rastreio {info.sax_localizador}</Pill>}
      {info?.sax_error && <Pill tone="error" title={info.sax_error}>Erro no último envio</Pill>}
      <span className="ax-spacer"/>
      <button type="button" className="aw-button ax-small" disabled={!connected || busy || blocked} title={!connected ? 'Produção não conectada' : blocked ? 'Aguardando o pagamento integral' : undefined} onClick={() => generate()}>{busy ? 'Enviando…' : info?.sax_os ? 'Reenviar OS' : 'Gerar OS'}</button>
    </div>
    {busy && <PaperFeed label="Gerando OS"/>}
    {info?.sax_error && <p className="ax-inline-error">{info.sax_error}</p>}
    {picker && <form className="ax-inline-form" onSubmit={searchClients}>
      <label className="grow">Cliente do SAX para esta OS<input value={busca} minLength={2} required onChange={e => setBusca(e.target.value)} placeholder="Nome, CPF/CNPJ ou código"/></label>
      <button className="aw-button aw-secondary ax-small">Buscar</button>
      {clients && <ul className="ax-results">{clients.length ? clients.map(c => <li key={c.codigo}><div><strong>#{c.codigo} · {c.nome}</strong><small>{c.cpf_cnpj ?? ''} {c.cidade ? '· ' + c.cidade + '/' + (c.estado ?? '') : ''}{c.bloqueado ? ' · bloqueado' : ''}</small></div><button type="button" className="aw-button ax-small" disabled={busy || c.bloqueado} onClick={() => generate(c.codigo)}>Gerar OS para este cliente</button></li>) : <li>Nenhum cliente encontrado.</li>}</ul>}
    </form>}
    <OrderTracking orderId={orderId} info={info} connected={connected} notify={notify} onUpdated={onUpdated}/>
  </div>;
}

// ---------- Acompanhamento do pedido ----------
type Readiness = {key: string; label: string; ok: boolean; detail: string};
type TimelineEvent = {id: string; kind: 'pedido' | 'producao' | 'entrega'; status: string; detail: string | null; localizador: string | null; source: string; created_at: string; user_name?: string | null};
type Tracking = {
  readiness: Readiness[]; timeline: TimelineEvent[];
  os: null | {os: number; pedido_id: number | null; cliente_codigo: number; cliente_nome: string | null; contrato: string | null; status: number | null; status_descricao: string | null; situacao: string | null; data_cadastro: string | null; previsao_entrega: string | null; total_geral: string | null};
  produtos: {codigo: number; descricao: string | null; quantidade: number; unitario: string | null; total: string | null; op: string | null; id_item?: number | null}[];
  delivery: null | {delivery_status: string | null; delivery_error: string | null; delivery_attempts: number; delivery_at: string | null; busy: boolean};
  files: {filename: string; ftp_path: string | null; delivered_at: string | null; blob_deleted_at: string | null; size_bytes: number}[];
};
type DeliveryReply = {status: 'enviado' | 'parcial' | 'erro' | 'ocupado' | 'ja-enviado'; message: string};
const DELIVERY_NAMES: Record<string, string> = {enviando: 'Enviando…', parcial: 'Envio pela metade', enviado: 'Entregue à produção', erro: 'Envio com problema'};
const SOURCE_NAMES: Record<string, string> = {cliente: 'Cliente', pagamento: 'Pagamento', admin: 'Equipe', producao: 'Produção', sistema: 'Sistema'};
const SITE_STATUS_NAMES: Record<string, string> = {draft: 'Pedido criado', awaiting_payment: 'Aguardando pagamento', receipt: 'Recebimento', paid: 'Pagamento confirmado', production: 'Aprovado para produção', shipped: 'Enviado', cancelled: 'Cancelado'};
const eventTitle = (event: TimelineEvent) => event.kind === 'entrega' ? (event.status === 'enviado' ? 'Entregue à produção' : 'Falha no envio à produção') : event.kind === 'producao' && isProductionStatus(event.status) ? PRODUCTION_LABELS[event.status] : SITE_STATUS_NAMES[event.status] ?? event.status;

/**
 * Conferência dos dados para a produção, OS guardada, linha do tempo e a situação do pedido na produção,
 * que a equipe pode alterar (com código de rastreio e observação). Carrega só quando aberto.
 */
function OrderTracking({orderId, info, connected, notify, onUpdated}: {orderId: string; info: OrderSax | undefined; connected: boolean; notify: Notify; onUpdated: () => void}) {
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<Tracking | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [authorizing, setAuthorizing] = useState(false);
  const [reason, setReason] = useState('');
  const current = isProductionStatus(info?.production_status) ? info.production_status : '';
  const [form, setForm] = useState<{status: ProductionStatus | ''; localizador: string; note: string}>({status: current, localizador: info?.sax_localizador ?? '', note: ''});
  const load = useCallback(async () => {
    setError('');
    try { setData(await adminApi<Tracking>(`producao/pedidos/${orderId}`)); } catch (e) { setError((e as Error).message); }
  }, [orderId]);
  // Abre: carrega. Depois de "Gerar OS" ou de um aviso da produção (o bloco do pedido muda), recarrega.
  const version = `${info?.sax_os ?? ''}|${info?.production_status ?? ''}|${info?.sax_synced_at ?? ''}|${info?.sax_localizador ?? ''}`;
  useEffect(() => { if (open) void load(); }, [open, version, load]);
  useEffect(() => { setForm(f => ({...f, status: current, localizador: info?.sax_localizador ?? f.localizador})); }, [current, info?.sax_localizador]);
  async function patch(body: Record<string, unknown>, message: string) {
    setBusy(true);
    try {
      await adminApi(`producao/pedidos/${orderId}`, {method: 'PATCH', body: JSON.stringify(body)});
      notify.onNotice(message);
      if (body.action === 'situacao') setForm(f => ({...f, note: ''}));
      if (body.action === 'autorizar') { setAuthorizing(false); setReason(''); }
      await load(); onUpdated();
    } catch (e) { notify.onError((e as Error).message); }
    finally { setBusy(false); }
  }
  /** Gera a OS (se faltar) e envia os JPGs; se o tempo do servidor acabar no meio, continua sozinho. */
  async function deliver() {
    setBusy(true);
    try {
      for (let round = 0; round < 15; round++) {
        let reply: DeliveryReply;
        try { reply = await adminApi<DeliveryReply>(`producao/pedidos/${orderId}`, {method: 'PATCH', body: JSON.stringify({action: 'entregar'})}); }
        catch (e) { notify.onError((e as Error).message); break; }
        if (reply.status === 'parcial') { notify.onNotice(reply.message); continue; }
        if (reply.status === 'enviado' || reply.status === 'ja-enviado') notify.onNotice(reply.message); else notify.onError(reply.message);
        break;
      }
      await load(); onUpdated();
    } finally { setBusy(false); }
  }
  if (!open) return <button type="button" className="aw-button aw-secondary ax-small" onClick={() => setOpen(true)}>Ver acompanhamento</button>;
  if (error && !data) return <div className="ax-tracking"><p className="ax-inline-error">{error}</p><button type="button" className="aw-button aw-secondary ax-small" onClick={() => void load()}>Tentar de novo</button></div>;
  if (!data) return <PrinterLoader compact label="Carregando o acompanhamento…"/>;
  const missing = data.readiness.filter(r => !r.ok);
  return <div className="ax-tracking">
    <span className="ax-eyebrow">DADOS PARA A PRODUÇÃO</span>
    <ul className="ax-checklist">{data.readiness.map(r => <li key={r.key} className={r.ok ? 'ok' : 'missing'}>
      {r.ok ? <CheckCircle2 size={15} aria-hidden="true"/> : <AlertTriangle size={15} aria-hidden="true"/>}
      <div><strong>{r.label}</strong><small>{r.detail}</small></div>
    </li>)}</ul>
    {missing.length > 0 && <p className="ax-hint">{missing.length === 1 ? 'Falta 1 item' : `Faltam ${missing.length} itens`} antes de mandar o pedido à produção.</p>}
    {data.readiness.some(r => r.key === 'pagamento' && !r.ok) && (authorizing
      ? <form className="ax-inline-form" onSubmit={e => { e.preventDefault(); void patch({action: 'autorizar', reason}, 'Produção autorizada. Agora é só enviar à produção.'); }}>
        <label className="grow">Motivo da autorização (fica registrado com o seu nome)<input value={reason} required minLength={5} maxLength={300} autoFocus placeholder="Ex.: cliente com prazo de pagamento combinado" onChange={e => setReason(e.target.value)}/></label>
        <button className="aw-button ax-small" disabled={busy || reason.trim().length < 5}>{busy ? 'Salvando…' : 'Autorizar'}</button>
        <button type="button" className="aw-button aw-secondary ax-small" disabled={busy} onClick={() => { setAuthorizing(false); setReason(''); }}>Cancelar</button>
      </form>
      : <button type="button" className="aw-button aw-secondary ax-small" onClick={() => setAuthorizing(true)}>Autorizar produção sem pagamento integral</button>)}

    {data.os && <>
      <span className="ax-eyebrow">ORDEM DE SERVIÇO</span>
      <p className="ax-os-line"><strong>OS {data.os.os}</strong>{data.os.pedido_id ? ` · pedido ${data.os.pedido_id}` : ''} · cliente #{data.os.cliente_codigo}{data.os.cliente_nome ? ' ' + data.os.cliente_nome : ''}{data.os.status_descricao ? ' · ' + data.os.status_descricao : ''}{data.os.previsao_entrega ? ' · previsão ' + new Date(data.os.previsao_entrega).toLocaleDateString('pt-BR', {timeZone: 'UTC'}) : ''}{data.os.total_geral ? ' · ' + money(Math.round(Number(data.os.total_geral) * 100)) : ''}</p>
      {data.produtos.length > 0 && <ul className="ax-os-items">{data.produtos.map((p, i) => <li key={i}>{p.quantidade}× {p.descricao ?? `código ${p.codigo}`} <small>#{p.codigo}{p.op ? ` · OP ${p.op}` : ''}</small></li>)}</ul>}
      <button type="button" className="aw-button aw-secondary ax-small" disabled={busy || !connected} title={connected ? undefined : 'Produção não conectada'} onClick={() => patch({action: 'atualizar'}, 'Situação da OS atualizada.')}><RefreshCw size={13}/> Atualizar pela OS</button>
    </>}

    <span className="ax-eyebrow">ENVIO À PRODUÇÃO (OS + JPGs PELO FTP)</span>
    {(() => {
      const d = data.delivery, delivered = data.files.filter(f => f.delivered_at).length, total = data.files.length;
      const state = d?.busy ? 'enviando' : d?.delivery_status ?? null;
      return <div className="ax-delivery">
        <p>{state ? <Pill tone={state === 'enviado' ? 'ok' : state === 'erro' ? 'error' : 'warn'}>{DELIVERY_NAMES[state] ?? state}</Pill> : <Pill tone="warn">Ainda não enviado</Pill>}
          {total > 0 && <small> {delivered} de {total} JPG(s) no FTP</small>}
          {d?.delivery_at && <small> · última tentativa {dateTime(d.delivery_at)}</small>}</p>
        {d?.delivery_error && state !== 'enviado' && <p className="ax-inline-error">{d.delivery_error}</p>}
        {state !== 'enviado' && <button type="button" className="aw-button ax-small" disabled={busy || !connected || Boolean(d?.busy)} title={connected ? undefined : 'Produção não conectada'} onClick={() => void deliver()}>{busy ? 'Enviando…' : state === 'parcial' ? 'Continuar envio' : state === 'erro' ? 'Tentar de novo' : 'Enviar à produção agora'}</button>}
        {delivered > 0 && <details><summary>Arquivos no FTP</summary><ul className="ax-os-items">{data.files.map(f => <li key={f.filename}>{f.filename} <small>{f.ftp_path ?? 'aguardando envio'}</small></li>)}</ul></details>}
      </div>;
    })()}

    <span className="ax-eyebrow">SITUAÇÃO NA PRODUÇÃO</span>
    {error && <p className="ax-inline-error">{error}</p>}
    <form className="ax-inline-form" onSubmit={e => { e.preventDefault(); if (!form.status) return; void patch({action: 'situacao', status: form.status, localizador: form.localizador.trim(), note: form.note}, 'Situação do pedido salva.'); }}>
      <label>Situação<select value={form.status} required onChange={e => setForm(f => ({...f, status: e.target.value as ProductionStatus}))}>
        <option value="" disabled>Escolha…</option>
        {PRODUCTION_STATUSES.map(s => <option key={s} value={s}>{PRODUCTION_LABELS[s]}</option>)}
      </select></label>
      <label>Código de rastreio<input value={form.localizador} maxLength={80} placeholder="AA123456789BR" title="Deixe em branco para apagar o código salvo" onChange={e => setForm(f => ({...f, localizador: e.target.value}))}/></label>
      <label className="grow">Observação (aparece na linha do tempo)<input value={form.note} maxLength={300} onChange={e => setForm(f => ({...f, note: e.target.value}))}/></label>
      <button className="aw-button ax-small" disabled={busy || !form.status}>{busy ? 'Salvando…' : 'Salvar situação'}</button>
    </form>

    <span className="ax-eyebrow">LINHA DO TEMPO</span>
    {data.timeline.length ? <ol className="ax-timeline">{data.timeline.map(event => <li key={event.id} data-kind={event.kind}>
      <time>{dateTime(event.created_at)}</time>
      <div><strong>{eventTitle(event)}</strong><small>{[event.detail, event.localizador ? 'Rastreio ' + event.localizador : '', SOURCE_NAMES[event.source] + (event.user_name ? ` (${event.user_name})` : '')].filter(Boolean).join(' · ')}</small></div>
    </li>)}</ol> : <p className="ax-hint">Nenhum passo registrado ainda.</p>}
  </div>;
}
