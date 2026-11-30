import Image from 'next/image';
import Link from 'next/link';
import {ArrowDown, ArrowUpRight, BookOpen, Gift, Sparkles} from 'lucide-react';
import {connection} from 'next/server';
import {ProductCard} from '@/components/product-card';
import {Reveal} from '@/components/reveal';
import {getProducts} from '@/lib/server/catalog';
import {getSiteContent} from '@/lib/server/content';

export default async function Home() {
  await connection();
  const [allProducts, content] = await Promise.all([getProducts(), getSiteContent()]);
  const availableAlbums=allProducts.filter(product=>!product.kind||product.kind==='album');
  const preferred=['album-24x34-antirrisco','album-24x30-acrilico','album-24x24-tecido'];
  const albums=[...preferred.map(id=>availableAlbums.find(product=>product.id===id)).filter((product):product is NonNullable<typeof product>=>!!product),...availableAlbums].filter((product,index,array)=>array.findIndex(item=>item.id===product.id)===index).slice(0,6);
  return <div className="zg-home">
    <section className="zg-hero zg-hero-modern" aria-labelledby="hero-title">
      <div className="zg-hero-copy">
        <span className="zg-eyebrow"><span/> {content.heroEyebrow}</span>
        <h1 id="hero-title">{content.heroTitle}</h1>
        <p>{content.heroDescription}</p>
        <div className="zg-hero-actions"><Link className="button zg-button" href="/albuns">Escolher meu álbum <ArrowUpRight size={18}/></Link><a className="zg-quiet-link" href="#colecoes">Ver os produtos <ArrowDown size={16}/></a></div>
      </div>
      <div className="zg-album-showcase" aria-label="Álbuns produzidos pela Zangraf">
        {albums.slice(0,3).map((album,index)=><Link href={'/albuns/'+album.id} key={album.id} className={'zg-showcase-card card-'+index}>
          <div>{album.imageUrl&&<Image src={album.imageUrl} alt={album.name} fill sizes="(max-width:760px) 65vw, 30vw" unoptimized={!album.imageUrl.startsWith('/')} preload={index===0}/>}</div>
          <span><strong>{album.name}</strong><ArrowUpRight size={18}/></span>
        </Link>)}
      </div>
    </section>

    <Reveal className="zg-category-strip" label="Explore as coleções">
      <Link href="/albuns"><i className="zg-cat-icon" aria-hidden="true"><BookOpen size={22} strokeWidth={1.5}/></i><span>Álbuns<small>O lugar das suas histórias</small></span><ArrowUpRight size={23} strokeWidth={1.2}/></Link>
      <Link href="/acessorios"><i className="zg-cat-icon" aria-hidden="true"><Sparkles size={22} strokeWidth={1.5}/></i><span>Acessórios<small>Detalhes que acompanham</small></span><ArrowUpRight size={23} strokeWidth={1.2}/></Link>
      <Link href="/estojos"><i className="zg-cat-icon" aria-hidden="true"><Gift size={22} strokeWidth={1.5}/></i><span>Estojos<small>Uma apresentação especial</small></span><ArrowUpRight size={23} strokeWidth={1.2}/></Link>
    </Reveal>

    <Reveal className="zg-section zg-collection" id="colecoes">
      <div className="zg-section-heading"><div><span className="zg-eyebrow">O SEU OLHAR, EM CADA ESCOLHA</span><h2>Encontre o seu<br/><em>próximo álbum.</em></h2></div><div className="zg-section-aside"><p>Encontre a combinação que traduz suas fotografias. Explore os modelos e conheça cada detalhe.</p></div></div>
      {albums.length ? <div className="zg-product-grid">{albums.map((product, index) => <ProductCard key={product.id} product={product} index={index}/>)}</div> : <div className="zg-empty-collection"><BookOpen size={28}/><h3>Novas histórias estão chegando.</h3><p>Em breve, conheça a coleção de álbuns Zangraf.</p></div>}
    </Reveal>

    <section className="zg-section zg-about" id="sobre" aria-labelledby="sobre-title">
      <div className="zg-about-label"><span className="zg-eyebrow">SOBRE A ZANGRAF</span><span className="zg-about-symbol" aria-hidden="true">Z</span></div>
      <div>
        <h2 id="sobre-title">{content.aboutTitle}</h2>
        <p>{content.aboutDescription}</p>
        <Link className="text-link" href="/albuns">Conhecer os álbuns <ArrowUpRight size={14}/></Link>
      </div>
    </section>
  </div>;
}
