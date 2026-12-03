'use client';

import {useState} from 'react';
import Link from 'next/link';
import {Search} from 'lucide-react';
import type {Product} from '@/lib/products';
import {minimumProductPrice} from '@/lib/pricing';
import {ProductCard} from './product-card';

export function Catalog({products}: {products: Product[]}) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('Todos');
  const [size,setSize]=useState('Todos');
  const [sort, setSort] = useState('collection');
  const normalize = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR').replace(/(\d)\s*[x×]\s*(?=\d)/g,'$1x');
  const categories = ['Todos', ...new Set(products.map(product => product.category))];
  const sizes=[...new Set(products.flatMap(product=>product.printSizes?.map(size=>size.label)??product.options.sizes))].sort((a,b)=>a.localeCompare(b,'pt-BR',{numeric:true}));
  const filtered = products.filter(product => (category === 'Todos' || product.category === category) && (size==='Todos'||(product.printSizes?.map(size=>size.label)??product.options.sizes).includes(size)) && normalize(product.name + ' ' + product.description).includes(normalize(query.trim())));
  if (sort === 'name') filtered.sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  if (sort === 'price') filtered.sort((a, b) => (minimumProductPrice(a)??Number.MAX_SAFE_INTEGER)-(minimumProductPrice(b)??Number.MAX_SAFE_INTEGER));
  if (!products.length) return <div className="zg-shop-empty"><h2>Em breve.</h2><Link className="button zg-button" href="/albuns">Ver os álbuns</Link></div>;
  return <div className="zg-catalog-results">
    <div className="zg-shop-bar">
      {categories.length>2&&<div className="zg-shop-types" role="group" aria-label="Tipo">{categories.map(value=><button type="button" key={value} aria-pressed={category===value} onClick={()=>setCategory(value)}>{value}</button>)}</div>}
      <div className="zg-shop-tools">
        {sizes.length>1&&<select aria-label="Tamanho" value={size} onChange={event=>setSize(event.target.value)}><option value="Todos">Tamanho</option>{sizes.map(size=><option key={size}>{size}</option>)}</select>}
        <select aria-label="Ordenar produtos" value={sort} onChange={event=>setSort(event.target.value)}><option value="collection">Ordenar</option><option value="name">Nome: A a Z</option><option value="price">Menor preço</option></select>
        <label className="zg-search"><Search size={17} aria-hidden="true"/><input type="search" aria-label="Buscar produto" placeholder="Buscar" value={query} onChange={event=>setQuery(event.target.value)}/></label>
      </div>
    </div>
    <span className="sr-only" aria-live="polite">{filtered.length} {filtered.length===1?'produto':'produtos'}</span>
    <div className="zg-product-grid" key={category+size+sort}>{filtered.map((product, index) => <ProductCard key={product.id} product={product} index={index}/>)}</div>
    {!filtered.length && <div className="zg-shop-empty"><h2>Nenhum produto encontrado.</h2><button className="button zg-button" onClick={()=>{setQuery('');setCategory('Todos');setSize('Todos');}}>Limpar busca</button></div>}
  </div>;
}
