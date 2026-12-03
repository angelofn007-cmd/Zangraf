import Image from 'next/image';
import Link from 'next/link';
import {Catalog} from './catalog';
import type {Product} from '@/lib/products';
import './wash.css';
import './catalog-page.css';

const CATEGORIES = [['/albuns', 'Álbuns'], ['/acessorios', 'Acessórios'], ['/estojos', 'Estojos'], ['/kits-layflat', 'Kits Layflat']] as const;

/** Três fotos diferentes, de preferência uma de cada tipo de produto. */
function showcase(products: Product[]) {
  const withPhoto = products.filter(product => product.imageUrl);
  const oneOfEach = withPhoto.filter((product, index, all) => all.findIndex(item => item.category === product.category) === index);
  return [...oneOfEach, ...withPhoto].map(product => product.imageUrl!).filter((url, index, all) => all.indexOf(url) === index).slice(0, 3);
}

/** Página de uma categoria da loja (álbuns, acessórios, estojos ou kits). */
export function CatalogPage({path, title, accent, products}: {path: (typeof CATEGORIES)[number][0]; title: string; accent: string; products: Product[]}) {
  const photos = showcase(products);
  return <div className="zg-wash"><section className="zg-section zg-catalog">
    <div className="zg-shop-top">
      <div>
        <h1>{title}<br/><em>{accent}</em></h1>
        <nav className="zg-catalog-nav" aria-label="Categorias de produtos">{CATEGORIES.map(([href, label]) => <Link key={href} href={href} aria-current={href === path ? 'page' : undefined}>{label}</Link>)}</nav>
      </div>
      {photos.length > 0 && <div className={'zg-shop-fan has-' + photos.length} aria-hidden="true">{photos.map(url => <div key={url}><Image src={url} alt="" fill sizes="(max-width:900px) 40vw, 20vw" unoptimized={!url.startsWith('/')} loading="eager"/></div>)}</div>}
    </div>
    <Catalog products={products}/>
  </section></div>;
}
