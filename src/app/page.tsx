import Link from 'next/link';
import {Fragment, type CSSProperties} from 'react';
import {ArrowDown, ArrowRight, ArrowUpRight, BookOpen, Gift, Sparkles} from 'lucide-react';
import {connection} from 'next/server';
import {HomeBook} from '@/components/home-book';
import {HomeFan} from '@/components/home-fan';
import {ProductCard} from '@/components/product-card';
import {Reveal} from '@/components/reveal';
import {shortProductName} from '@/lib/products';
import {getProducts} from '@/lib/server/catalog';
import {getSiteContent} from '@/lib/server/content';
import '@/components/wash.css';

/** Cada palavra do título sobe de dentro de uma máscara, uma depois da outra (o texto continua inteiro para leitores de tela). */
const heroWords = (text: string, from = 0) => text.split(/\s+/).filter(Boolean).map((word, index) => <Fragment key={index}>{index > 0 && ' '}<span className="zg-w"><span style={{'--i': from + index} as CSSProperties}>{word}</span></span></Fragment>);

export default async function Home() {
  await connection();
  const [allProducts, content] = await Promise.all([getProducts(), getSiteContent()]);
  const availableAlbums=allProducts.filter(product=>!product.kind||product.kind==='album');
  const preferred=['album-24x34-antirrisco','album-24x30-acrilico','album-24x24-tecido'];
  const albums=[...preferred.map(id=>availableAlbums.find(product=>product.id===id)).filter((product):product is NonNullable<typeof product>=>!!product),...availableAlbums].filter((product,index,array)=>array.findIndex(item=>item.id===product.id)===index).slice(0,9);
  const featured=albums.slice(0,3), collection=albums.slice(3);
  // A última frase do título fica em itálico ("A vida acontece. *O álbum fica.*"); o título vem do painel.
  const [heroLead, ...heroSentences] = content.heroTitle.split(/(?<=[.!?])\s+/);
  const heroRest = heroSentences.join(' ');
  return <div className="zg-home zg-wash">
    <HomeBook>
      <p className="zg-hero-eyebrow zg-rise"><span className="zg-hero-dots" aria-hidden="true"><i/><i/><i/><i/><i/></span>Álbuns fotográficos</p>
      <h1 id="hero-title">{heroWords(heroLead)}{heroRest && <> <em>{heroWords(heroRest, heroLead.split(/\s+/).length)}<svg className="zg-hero-mark" viewBox="0 0 200 20" preserveAspectRatio="none" aria-hidden="true"><path d="M3 12.5C48 7.5 118 15.5 197 8.5" pathLength={1}/></svg></em></>}</h1>
      <p className="zg-hero-lead zg-rise">Você monta online. Nós imprimimos e entregamos.</p>
      <div className="zg-hero-actions zg-rise">
        <Link className="button zg-button" href="/albuns">Criar meu álbum<ArrowRight size={18} strokeWidth={1.8} aria-hidden="true"/></Link>
        <a className="zg-hero-more" href="#colecoes">Ver a coleção<ArrowDown size={16} strokeWidth={1.8} aria-hidden="true"/></a>
      </div>
    </HomeBook>

    <HomeFan albums={featured.map(album => ({id: album.id, name: shortProductName(album), category: album.category, imageUrl: album.imageUrl}))}/>

    <Reveal className="zg-category-strip" label="Explore as coleções">
      <Link href="/albuns"><i className="zg-cat-icon" aria-hidden="true"><BookOpen size={22} strokeWidth={1.5}/></i><span>Álbuns</span><ArrowUpRight size={23} strokeWidth={1.2}/></Link>
      <Link href="/acessorios"><i className="zg-cat-icon" aria-hidden="true"><Sparkles size={22} strokeWidth={1.5}/></i><span>Acessórios</span><ArrowUpRight size={23} strokeWidth={1.2}/></Link>
      <Link href="/estojos"><i className="zg-cat-icon" aria-hidden="true"><Gift size={22} strokeWidth={1.5}/></i><span>Estojos</span><ArrowUpRight size={23} strokeWidth={1.2}/></Link>
    </Reveal>

    <Reveal className="zg-section zg-collection" id="colecoes">
      <div className="zg-section-heading"><h2>Encontre o seu<br/><em>próximo álbum.</em></h2><Link className="zg-quiet-link" href="/albuns">Ver todos</Link></div>
      {collection.length ? <div className="zg-product-grid">{collection.map((product, index) => <ProductCard key={product.id} product={product} index={index}/>)}</div> : <div className="zg-empty-collection"><BookOpen size={28}/><h3>Novas histórias estão chegando.</h3><p>Em breve, conheça a coleção de álbuns Zangraf.</p></div>}
    </Reveal>
  </div>;
}
