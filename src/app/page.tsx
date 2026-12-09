import Link from 'next/link';
import {ArrowUpRight, BookOpen, Gift, Sparkles} from 'lucide-react';
import {connection} from 'next/server';
import {HomeHero} from '@/components/home-hero';
import {HomeFan} from '@/components/home-fan';
import {ProductCard} from '@/components/product-card';
import {Reveal} from '@/components/reveal';
import {shortProductName} from '@/lib/products';
import {getProducts} from '@/lib/server/catalog';
import {getSiteContent} from '@/lib/server/content';
import '@/components/wash.css';
import '@/components/home.css';
import '@/components/home-hp.css'; // TESTE 04/12: página inicial com as cores da HP

export default async function Home() {
  await connection();
  const [allProducts, content] = await Promise.all([getProducts(), getSiteContent()]);
  const availableAlbums=allProducts.filter(product=>!product.kind||product.kind==='album');
  // Leque do topo, na ordem pedida em 09/12/2026: um acessório, um álbum e um estojo (a foto principal do estojo 30 × 30 é a de madeira)
  const fanIds=['bolacha-quadrada-10x10','album-24x34-antirrisco','estojo-30x30'];
  const featured=fanIds.map(id=>allProducts.find(product=>product.id===id)).filter((product):product is NonNullable<typeof product>=>!!product);
  const preferred=['album-24x30-acrilico','album-24x24-tecido'];
  const collection=[...preferred.map(id=>availableAlbums.find(product=>product.id===id)).filter((product):product is NonNullable<typeof product>=>!!product),...availableAlbums].filter((product,index,array)=>array.findIndex(item=>item.id===product.id)===index&&!fanIds.includes(product.id)).slice(0,6);
  return <div className="zg-home zg-wash">
    <HomeHero title={content.heroTitle}/>

    <HomeFan albums={featured.map(product => {
      // Nomes curtos para caber no cartão do leque: "Estojo 30 × 30 cm"; na bolacha, o formato vai para o rótulo de cima,
      // como o acabamento nos álbuns ("Quadrada" / "Bolacha 10 × 10")
      const name=shortProductName(product).replace(/ para álbum /i, ' '), shape=/^(.+?) (quadrada|redonda)$/i.exec(name);
      return {id: product.id, href: (!product.kind||product.kind==='album' ? '/albuns/' : '/produtos/') + product.id, name: shape ? shape[1] : name, category: shape ? shape[2][0].toUpperCase()+shape[2].slice(1) : product.category, imageUrl: product.imageUrl};
    })}/>

    <Reveal className="zg-category-strip" label="Explore as coleções">
      <Link href="/acessorios"><i className="zg-cat-icon" aria-hidden="true"><Sparkles size={22} strokeWidth={1.5}/></i><span>Acessórios</span><ArrowUpRight size={23} strokeWidth={1.2}/></Link>
      <Link href="/albuns"><i className="zg-cat-icon" aria-hidden="true"><BookOpen size={22} strokeWidth={1.5}/></i><span>Álbuns</span><ArrowUpRight size={23} strokeWidth={1.2}/></Link>
      <Link href="/estojos"><i className="zg-cat-icon" aria-hidden="true"><Gift size={22} strokeWidth={1.5}/></i><span>Estojos</span><ArrowUpRight size={23} strokeWidth={1.2}/></Link>
    </Reveal>

    <Reveal className="zg-section zg-collection" id="colecoes">
      <div className="zg-section-heading"><h2>Encontre o seu<br/><em>próximo álbum.</em></h2><Link className="zg-quiet-link" href="/albuns">Ver todos</Link></div>
      {collection.length ? <div className="zg-product-grid">{collection.map((product, index) => <ProductCard key={product.id} product={product} index={index}/>)}</div> : <div className="zg-empty-collection"><BookOpen size={28}/><h3>Novas histórias estão chegando.</h3><p>Em breve, conheça a coleção de álbuns Zangraf.</p></div>}
    </Reveal>
  </div>;
}
