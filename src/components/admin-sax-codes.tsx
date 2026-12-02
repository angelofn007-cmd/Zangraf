'use client';
import {useEffect, useMemo, useState} from 'react';
import {Search, X} from 'lucide-react';
import {capaRanges, GRAMATURAS, type CapaRegra, type ProductLike, type SaxSlot, type SaxTipo} from '@/lib/sax-codes.mjs';
import {adminApi} from './admin-ui';

type Codes = {siteProductId: string; name: string; tipo: SaxTipo; capaRegra: CapaRegra; laminaQuantidade: 'por_lamina' | 'por_album'; slots: SaxSlot[]; saved: boolean; blank: number};
type SaxProduct = {codigo: number; descricao: string; tipo?: string; ativo?: boolean; dimensoes?: {largura_total?: number; altura_total?: number} | null};

const REGRAS: {value: CapaRegra; label: string}[] = [
  {value: 'unica', label: 'Um código só (Acrílico, PS, Vidro)'},
  {value: 'cada_5', label: 'Um código a cada 5 lâminas, por gramatura (Anti-Risco)'},
  {value: 'faixas_1500', label: 'Até 20 e de 21 a 40 lâminas (1500 g)'},
  {value: 'nenhuma', label: 'Sem código de capa (Tecido)'},
  {value: 'personalizada', label: 'Faixas personalizadas'},
];
const TIPOS: Record<SaxTipo, string> = {
  album: 'Álbum: 4 códigos de lâmina (500 g e 800 g, fosco e brilho) + capa conforme a regra',
  kit: 'Kit: 4 códigos de lâmina + capa conforme a regra',
  estojo: 'Estojo: códigos a definir',
  acessorio: 'Acessório: 1 código',
};

// Lista da produção carregada uma vez por página (todos os produtos, inclusive inativos).
let catalogPromise: Promise<SaxProduct[]> | null = null;
function loadCatalog() {
  catalogPromise ??= adminApi<{produtos: SaxProduct[]}>('producao/produtos?ativos=0&todos=1')
    .then(r => r.produtos)
    .catch(error => { catalogPromise = null; throw error; });
  return catalogPromise;
}
const plain = (text: string) => text.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase();
const measure = (p: SaxProduct) => p.dimensoes?.largura_total && p.dimensoes?.altura_total ? `${p.dimensoes.largura_total} × ${p.dimensoes.altura_total} mm` : '';

/**
 * Códigos do SAX de um produto. Ficam em branco até serem preenchidos; a OS só sai
 * quando os códigos usados pelo pedido estiverem preenchidos. Cada espaço tem uma busca
 * na lista de produtos da produção (por nome ou código).
 * Não usa <form>: fica dentro do formulário do produto.
 */
export function ProductSaxCodes({productId, product, onSaved}: {productId: string; product: ProductLike; onSaved?: (slots: SaxSlot[]) => void}) {
  const [codes, setCodes] = useState<Codes | null>(null);
  const [text, setText] = useState<Record<string, string>>({});
  const [status, setStatus] = useState<{tone: 'ok' | 'error' | 'info'; message: string} | null>(null);
  const [busy, setBusy] = useState(false);
  const [catalog, setCatalog] = useState<SaxProduct[] | null>(null);
  const [catalogError, setCatalogError] = useState('');
  const [picking, setPicking] = useState<string | null>(null);
  const [query, setQuery] = useState('');

  const keyOf = (slot: SaxSlot) => `${slot.parte}#${slot.ordem}`;
  function load(next: Codes) {
    setCodes(next);
    setText(Object.fromEntries(next.slots.map(slot => [keyOf(slot), slot.codigo ? String(slot.codigo) : ''])));
  }
  useEffect(() => {
    let alive = true;
    adminApi<{codes: Codes}>(`producao/codigos?produto=${encodeURIComponent(productId)}`)
      .then(r => { if (alive) load(r.codes); })
      .catch(e => { if (alive) setStatus({tone: 'error', message: (e as Error).message}); });
    loadCatalog().then(list => { if (alive) setCatalog(list); }).catch(e => { if (alive) setCatalogError((e as Error).message); });
    return () => { alive = false; };
  }, [productId]);

  const byCode = useMemo(() => new Map((catalog ?? []).map(p => [p.codigo, p])), [catalog]);
  const results = useMemo(() => {
    if (!catalog || !picking) return [];
    const words = plain(query).split(/\s+/).filter(Boolean);
    if (!words.length) return [];
    return catalog.filter(p => { const t = plain(`${p.codigo} ${p.descricao}`); return words.every(w => t.includes(w)); })
      .sort((a, b) => Number(b.ativo !== false) - Number(a.ativo !== false) || a.descricao.localeCompare(b.descricao)).slice(0, 12);
  }, [catalog, picking, query]);

  if (!codes) return <fieldset className="ax-sax-codes"><legend>Códigos SAX</legend><p className="ax-note">{status?.message ?? 'Carregando códigos…'}</p></fieldset>;

  const isAlbum = codes.tipo === 'album' || codes.tipo === 'kit';
  const size = (product.printSizes?.[0]?.label ?? '').replace(/\s*cm$/, '').replace(/\s*×\s*/, 'X');
  function hint(slot: SaxSlot) {
    if (slot.parte === 'lamina') return `LAMINA ${size} LAYFLAT ${slot.acabamento ?? ''} ${slot.gramatura?.replace(/\s*g$/, '') ?? ''}`;
    if (slot.parte === 'capa') return `ENCADERNADO LAYFLAT ${size}${slot.laminasDe && codes?.capaRegra === 'cada_5' ? ` ${slot.laminasDe}L` : ''}${slot.gramatura ? ' ' + slot.gramatura.replace(/\s+/g, '') : ''}`;
    return product.printSizes?.[0]?.label ? `ESTOJO ${size}` : '';
  }
  function changeRegra(regra: CapaRegra) {
    if (!codes) return;
    const capas = regra === 'personalizada'
      ? codes.slots.filter(s => s.parte === 'capa')
      : capaRanges(product, regra).map((range, i) => ({parte: 'capa' as const, ordem: i + 1, acabamento: null, gramatura: null, ...range, codigo: null}));
    setCodes({...codes, capaRegra: regra, slots: [...codes.slots.filter(s => s.parte !== 'capa'), ...capas]});
  }
  function updateSlot(slot: SaxSlot, patch: Partial<SaxSlot>) {
    if (!codes) return;
    setCodes({...codes, slots: codes.slots.map(s => s === slot ? {...s, ...patch} : s)});
  }
  function addFaixa() {
    if (!codes) return;
    const capas = codes.slots.filter(s => s.parte === 'capa');
    setCodes({...codes, slots: [...codes.slots, {parte: 'capa', ordem: capas.length + 1, rotulo: `Capa · faixa ${capas.length + 1}`, laminasDe: null, laminasAte: null, gramatura: null, acabamento: null, codigo: null}]});
  }
  async function save() {
    if (!codes) return;
    setBusy(true); setStatus(null);
    try {
      const slots = codes.slots.map(slot => ({...slot, codigo: text[keyOf(slot)]?.trim() || null}));
      const result = await adminApi<{codes: Codes}>('producao/codigos', {method: 'PUT', body: JSON.stringify({siteProductId: productId, capaRegra: codes.capaRegra, laminaQuantidade: codes.laminaQuantidade, slots})});
      load(result.codes); onSaved?.(result.codes.slots);
      setStatus({tone: 'ok', message: result.codes.blank ? `Códigos salvos. ${result.codes.blank} ainda em branco.` : 'Todos os códigos preenchidos.'});
    } catch (e) { setStatus({tone: 'error', message: (e as Error).message}); } finally { setBusy(false); }
  }
  function openPicker(slot: SaxSlot) {
    const key = keyOf(slot);
    if (picking === key) { setPicking(null); return; }
    setPicking(key); setQuery(hint(slot).replace(/\s+/g, ' ').trim());
  }

  const row = (slot: SaxSlot) => {
    const key = keyOf(slot), code = Number(text[key]), chosen = code ? byCode.get(code) : undefined;
    return (
      <div className="ax-sax-item" key={key}>
        <div className="ax-sax-row">
          {codes.capaRegra === 'personalizada' && slot.parte === 'capa'
            ? <span className="ax-sax-range">
                <input aria-label="Rótulo" value={slot.rotulo} maxLength={80} onChange={e => updateSlot(slot, {rotulo: e.target.value})}/>
                <input aria-label="De (lâminas)" inputMode="numeric" placeholder="de" value={slot.laminasDe ?? ''} onChange={e => updateSlot(slot, {laminasDe: e.target.value ? Number(e.target.value) : null})}/>
                <input aria-label="Até (lâminas)" inputMode="numeric" placeholder="até" value={slot.laminasAte ?? ''} onChange={e => updateSlot(slot, {laminasAte: e.target.value ? Number(e.target.value) : null})}/>
              </span>
            : <span className="ax-sax-label">{slot.rotulo}{slot.parte === 'capa' && slot.laminasDe !== null && codes.capaRegra !== 'cada_5' ? <small> ({slot.laminasDe} a {slot.laminasAte} lâminas)</small> : null}</span>}
          <span className="ax-sax-code">
            <input aria-label={`Código SAX: ${slot.rotulo}`} inputMode="numeric" pattern="\d*" placeholder="em branco" value={text[key] ?? ''}
              onChange={e => setText({...text, [key]: e.target.value.replace(/\D/g, '')})}/>
            <button type="button" className="ax-sax-find" aria-label={`Buscar na produção: ${slot.rotulo}`} aria-expanded={picking === key} disabled={!catalog} title={catalogError || 'Buscar na lista da produção'} onClick={() => openPicker(slot)}>
              {picking === key ? <X size={14}/> : <Search size={14}/>}
            </button>
          </span>
        </div>
        {text[key] && <p className={'ax-sax-desc' + (chosen ? (chosen.ativo === false ? ' inactive' : '') : ' unknown')}>
          {chosen ? <>{chosen.descricao}{measure(chosen) ? ` · ${measure(chosen)}` : ''}{chosen.ativo === false ? ' · INATIVO na produção' : ''}</> : catalog ? 'Código não encontrado na lista da produção.' : ''}
        </p>}
        {picking === key && <div className="ax-sax-picker">
          <input autoFocus aria-label="Buscar produto da produção" value={query} placeholder="Ex.: LAMINA 24X34 FOSCO 500" onChange={e => setQuery(e.target.value)}/>
          <ul>{results.length ? results.map(p => <li key={p.codigo}><button type="button" onClick={() => { setText({...text, [key]: String(p.codigo)}); setPicking(null); }}>
            <strong>{p.codigo}</strong> {p.descricao}<small>{[measure(p), p.tipo, p.ativo === false ? 'inativo' : ''].filter(Boolean).join(' · ')}</small>
          </button></li>) : <li className="ax-note">{query.trim() ? 'Nada encontrado. Tente menos palavras.' : 'Digite parte do nome ou o código.'}</li>}</ul>
        </div>}
      </div>
    );
  };

  const laminas = codes.slots.filter(s => s.parte === 'lamina');
  const capas = codes.slots.filter(s => s.parte === 'capa');
  const byStock = codes.capaRegra === 'cada_5' && capas.some(s => s.gramatura);
  return (
    <fieldset className="ax-sax-codes">
      <legend>Códigos SAX</legend>
      <p className="ax-note">{TIPOS[codes.tipo]}. Os códigos podem ficar em branco por enquanto; a OS só é gerada quando os códigos usados pelo pedido estiverem preenchidos.</p>
      {catalogError && <p className="ax-note">Lista da produção indisponível ({catalogError}). Digite os códigos.</p>}
      {isAlbum && <div className="ax-sax-options">
        <label>Regra da capa<select value={codes.capaRegra} onChange={e => changeRegra(e.target.value as CapaRegra)}>{REGRAS.map(r => <option key={r.value} value={r.value}>{r.label}</option>)}</select></label>
        <label>Quantidade de lâmina na OS<select value={codes.laminaQuantidade} onChange={e => setCodes({...codes, laminaQuantidade: e.target.value as Codes['laminaQuantidade']})}><option value="por_lamina">Lâminas × álbuns</option><option value="por_album">1 por álbum</option></select></label>
      </div>}
      {isAlbum && <h4>Lâminas</h4>}
      {laminas.map(row)}
      {isAlbum && codes.capaRegra !== 'nenhuma' && <h4>Capa</h4>}
      {isAlbum && codes.capaRegra === 'nenhuma' && <p className="ax-note">Sem código de capa: só as lâminas são personalizáveis.</p>}
      {byStock ? GRAMATURAS.map(g => <div key={g} className="ax-sax-group"><h5>{g}</h5>{capas.filter(s => s.gramatura === g).map(row)}</div>) : capas.map(row)}
      {codes.slots.filter(s => s.parte === 'componente').map(row)}
      <div className="ax-sax-actions">
        {isAlbum && codes.capaRegra === 'personalizada' && <button type="button" className="aw-button aw-secondary" onClick={addFaixa}>Adicionar faixa</button>}
        <button type="button" className="aw-button" disabled={busy} onClick={save}>{busy ? 'Salvando…' : 'Salvar códigos SAX'}</button>
        {status && <span role="status" className={`ax-sax-status ${status.tone}`}>{status.message}</span>}
      </div>
    </fieldset>
  );
}
