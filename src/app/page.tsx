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
  // Leque do topo (09/12/2026): álbum 24 × 34 acrílico, álbum 24 × 34 Anti-Risco e estojo 30 × 30 (a foto principal dele é a de madeira).
  // O acrílico usa a segunda foto (de frente): a primeira é a mesma do 24 × 30 acrílico, que abre a coleção logo abaixo.
  const fanIds=['album-24x34-acrilico','album-24x34-antirrisco','estojo-30x30'];
  const fanImage:Record<string,string>={'album-24x34-acrilico':'/catalogo/d07398722644e1cac8d03230.jpg'};
  const featured=fanIds.map(id=>allProducts.find(product=>product.id===id)).filter((product):product is NonNullable<typeof product>=>!!product);
  // Coleção: o 24 × 34 Anti-Risco entra no quarto lugar (pedido de 09/12/2026, mesmo estando no leque) e nunca aparecem
  // duas fotos iguais: produtos diferentes que usam a mesma foto (como os 1500 gramas 22 × 30 e 24 × 30) ficam só no primeiro.
  const preferred=['album-24x30-acrilico','album-24x24-tecido','album-22x30-1500-gramas','album-24x34-antirrisco'];
  const seenImages=new Set<string>();
  const collection=[...preferred.map(id=>availableAlbums.find(product=>product.id===id)).filter((product):product is NonNullable<typeof product>=>!!product),...availableAlbums]
    .filter((product,index,array)=>array.findIndex(item=>item.id===product.id)===index&&(product.id==='album-24x34-antirrisco'||!fanIds.includes(product.id)))
    .filter(product=>{if(!product.imageUrl)return true;if(seenImages.has(product.imageUrl))return false;seenImages.add(product.imageUrl);return true;})
    .slice(0,6);
  return <div className="zg-home zg-wash">
    <HomeHero title={content.heroTitle}/>

    <HomeFan albums={featured.map(product => {
      // Nomes curtos para caber no cartão do leque: "Estojo 30 × 30 cm"; na bolacha, o formato vai para o rótulo de cima,
      // como o acabamento nos álbuns ("Quadrada" / "Bolacha 10 × 10")
      const name=shortProductName(product).replace(/ para álbum /i, ' '), shape=/^(.+?) (quadrada|redonda)$/i.exec(name);
      return {id: product.id, href: (!product.kind||product.kind==='album' ? '/albuns/' : '/produtos/') + product.id, name: shape ? shape[1] : name, category: shape ? shape[2][0].toUpperCase()+shape[2].slice(1) : product.category, imageUrl: (product.imageUrls?.includes(fanImage[product.id]) ? fanImage[product.id] : null) ?? product.imageUrl};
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
