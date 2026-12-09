'use client';
import {useEffect, useMemo, useRef, useState} from 'react';
import {ArrowLeft, ArrowRight, Package, Plus, Search, X} from 'lucide-react';
import type {Product} from '@/lib/products';

type HomeProduct = Product & {active: boolean};
export type FanChoice = {id: string; image?: string} | null;

const photosOf = (product: Product) => [...new Set([product.imageUrl, ...(product.imageUrls ?? [])].filter((url): url is string => !!url))];
const fanFrom = (products: HomeProduct[]): FanChoice[] => [1, 2, 3].map(position => {
  const product = products.find(item => item.homeFan === position);
  return product ? {id: product.id, ...(product.homeFanImage ? {image: product.homeFanImage} : {})} : null;
});
const featuredFrom = (products: HomeProduct[]) => products.filter(item => item.homeFeatured).sort((a, b) => a.homeFeatured! - b.homeFeatured!).map(item => item.id);

/** Aba Conteúdo → Página inicial: o carrossel do topo (três produtos, com a foto de cada um) e os destaques. */
export function HomePageEditor({products, pending, onSave}: {products: HomeProduct[]; pending: boolean; onSave: (fan: FanChoice[], featured: string[]) => Promise<void>}) {
  const [fan, setFan] = useState(() => fanFrom(products));
  const [featured, setFeatured] = useState(() => featuredFrom(products));
  const [picking, setPicking] = useState<{list: 'fan'; slot: number} | {list: 'featured'} | null>(null);
  const byId = useMemo(() => new Map(products.map(product => [product.id, product])), [products]);
  const saved = JSON.stringify([fanFrom(products), featuredFrom(products)]);
  const changed = JSON.stringify([fan, featured]) !== saved;
  const visible = (id: string) => byId.get(id);

  function choose(product: HomeProduct) {
    if (!picking) return;
    if (picking.list === 'fan') setFan(fan.map((choice, index) => index === picking.slot ? {id: product.id} : choice?.id === product.id ? null : choice));
    else setFeatured([...featured, product.id]);
    setPicking(null);
  }
  const move = (index: number, target: number) => { const next = [...featured]; const [id] = next.splice(index, 1); next.splice(target, 0, id); setFeatured(next); };
  const excluded = picking?.list === 'featured' ? new Set(featured) : new Set<string>();

  return <div className="aw-panel ah">
    <div className="aw-panel-heading"><h2>Página inicial</h2>
      <div className="ah-actions">{changed && <button type="button" className="aw-button aw-secondary" disabled={pending} onClick={() => { setFan(fanFrom(products)); setFeatured(featuredFrom(products)); }}>Desfazer</button>}
        <button type="button" className="aw-button" disabled={pending || !changed} onClick={() => void onSave(fan, featured)}>{pending ? 'Salvando…' : 'Salvar'}</button></div></div>

    <section className="ah-section" aria-labelledby="ah-fan"><h3 id="ah-fan">Carrossel do topo</h3>
      <div className="ah-fan">{fan.map((choice, slot) => {
        const product = choice && visible(choice.id);
        const photos = product ? photosOf(product) : [];
        const image = choice?.image && photos.includes(choice.image) ? choice.image : photos[0];
        const label = ['Esquerda', 'Meio', 'Direita'][slot];
        return <div className={'ah-slot' + (slot === 1 ? ' is-middle' : '')} key={slot}>
          <span className="ah-slot-label">{label}</span>
          {product ? <>
            <button type="button" className="ah-slot-photo" onClick={() => setPicking({list: 'fan', slot})} aria-label={`Trocar o produto da ${label.toLowerCase()}`}>
              {image ? <img src={image} alt=""/> : <Package size={32}/>}<span>Trocar</span></button>
            <div className="ah-slot-name"><strong>{product.name}</strong>{!product.active && <small>Inativo: não aparece</small>}
              <button type="button" className="aw-icon-button" aria-label={`Tirar ${product.name} do carrossel`} onClick={() => setFan(fan.map((item, index) => index === slot ? null : item))}><X size={16}/></button></div>
            {photos.length > 1 && <div className="ah-thumbs" role="radiogroup" aria-label={`Foto da ${label.toLowerCase()}`}>{photos.map((url, index) =>
              <button type="button" role="radio" aria-checked={url === image} aria-label={`Foto ${index + 1}`} key={url} className={url === image ? 'is-active' : ''}
                onClick={() => setFan(fan.map((item, i) => i === slot && item ? {id: item.id, ...(index ? {image: url} : {})} : item))}><img src={url} alt=""/></button>)}</div>}
          </> : <button type="button" className="ah-empty" onClick={() => setPicking({list: 'fan', slot})}><Plus size={26}/><span>Escolher produto</span></button>}
        </div>;
      })}</div>
    </section>

    <section className="ah-section" aria-labelledby="ah-featured"><h3 id="ah-featured">Destaques</h3>
      <ol className="ah-featured">{featured.map((id, index) => {
        const product = visible(id);
        if (!product) return null;
        const photo = photosOf(product)[0];
        return <li key={id}>
          <span className="ah-number">{index + 1}</span>
          <div className="ah-card-photo">{photo ? <img src={photo} alt=""/> : <Package size={26}/>}</div>
          <strong>{product.name}</strong>{!product.active && <small>Inativo: não aparece</small>}
          <div className="ah-card-actions">
            <button type="button" className="aw-icon-button" aria-label={`Mover ${product.name} para antes`} disabled={index === 0} onClick={() => move(index, index - 1)}><ArrowLeft size={16}/></button>
            <button type="button" className="aw-icon-button" aria-label={`Mover ${product.name} para depois`} disabled={index === featured.length - 1} onClick={() => move(index, index + 1)}><ArrowRight size={16}/></button>
            <button type="button" className="aw-icon-button" aria-label={`Tirar ${product.name} dos destaques`} onClick={() => setFeatured(featured.filter(item => item !== id))}><X size={16}/></button>
          </div>
        </li>;
      })}
        {featured.length < 12 && <li className="ah-add"><button type="button" className="ah-empty" onClick={() => setPicking({list: 'featured'})}><Plus size={26}/><span>Adicionar</span></button></li>}
      </ol>
    </section>

    {picking && <ProductPicker products={products.filter(product => !excluded.has(product.id))} onPick={choose} onClose={() => setPicking(null)}/>}
  </div>;
}

function ProductPicker({products, onPick, onClose}: {products: HomeProduct[]; onPick: (product: HomeProduct) => void; onClose: () => void}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [query, setQuery] = useState('');
  useEffect(() => { ref.current?.showModal(); }, []);
  const words = query.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').split(/\s+/).filter(Boolean);
  const list = products.filter(product => { const text = `${product.name} ${product.category}`.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''); return words.every(word => text.includes(word)); });
  return <dialog ref={ref} className="aw-dialog ah-picker" onCancel={event => { event.preventDefault(); onClose(); }} onClick={event => { if (event.target === ref.current) onClose(); }}>
    <div className="aw-dialog-heading"><h2>Escolher produto</h2><button type="button" className="aw-icon-button" onClick={onClose} aria-label="Fechar"><X size={22}/></button></div>
    <div className="ah-picker-body">
      <label className="aw-search"><Search size={17}/><input autoFocus aria-label="Buscar produto" placeholder="Buscar" value={query} onChange={event => setQuery(event.target.value)}/></label>
      <div className="ah-picker-grid">{list.map(product => { const photo = photosOf(product)[0]; return <button type="button" key={product.id} onClick={() => onPick(product)}>
        <span className="ah-card-photo">{photo ? <img src={photo} alt=""/> : <Package size={26}/>}</span><strong>{product.name}</strong>{!product.active && <small>Inativo</small>}</button>; })}
        {!list.length && <p className="ah-none">Nenhum produto encontrado.</p>}</div>
    </div>
  </dialog>;
}
