import Image from 'next/image';
import Link from 'next/link';
import {Fragment, type CSSProperties} from 'react';
import {ArrowDown, ArrowRight, ArrowUpRight} from 'lucide-react';
import {minimumProductPrice} from '@/lib/pricing';
import {shortProductName, type Product} from '@/lib/products';
import {HeroCount} from './hero-count';
import './home-hero.css';

const money = new Intl.NumberFormat('pt-BR', {style: 'currency', currency: 'BRL'});
/** Os três álbuns da vitrine (fotos de estúdio diferentes das do leque logo abaixo); se faltar algum, entra outro com foto. */
const SHOWCASE = ['album-30x40-vidro', 'album-30x30-acrilico', 'album-30x30-ps'];
const MEASURE = /(\d+(?:,\d+)?)\s*×\s*(\d+(?:,\d+)?)\s*cm/;
/** A medida ("30 × 40 cm") nunca se parte entre duas linhas. */
const keepMeasure = (text: string) => text.replace(/(\d+(?:,\d+)?) × (\d+(?:,\d+)?) cm/g, '$1 × $2 cm');

/** Cada palavra do título sobe de dentro de uma máscara, uma depois da outra (o texto continua inteiro para leitores de tela). */
const words = (text: string, from = 0) => text.split(/\s+/).filter(Boolean).map((word, index) => <Fragment key={index}>{index > 0 && ' '}<span className="zg-w"><span style={{'--i': from + index} as CSSProperties}>{word}</span></span></Fragment>);

const priceOf = (album: Product) => {
  const price = minimumProductPrice(album);
  return price === null ? null : (album.albumPricing?.length ? 'A partir de ' : '') + money.format(price / 100);
};

/**
 * Entrada da loja: à esquerda o texto do painel (rótulo, título e descrição), as ações e três números do catálogo;
 * à direita uma vitrine com três álbuns de verdade, fotografados no estúdio, cada um levando ao seu produto.
 */
export function HomeHero({albums, eyebrow, title, description}: {albums: Product[]; eyebrow: string; title: string; description: string}) {
  const withPhoto = albums.filter(album => album.imageUrl);
  const picked = [...SHOWCASE.map(id => withPhoto.find(album => album.id === id)), ...withPhoto]
    .filter((album, index, list): album is Product => !!album && list.findIndex(item => item?.imageUrl === album.imageUrl) === index)
    .slice(0, 3);
  // Números de verdade, tirados do catálogo (só aparecem quando dizem alguma coisa).
  const facts = [
    {value: albums.length, label: 'modelos de álbum'},
    {value: new Set(albums.map(album => album.name.match(MEASURE)?.slice(1, 3).join('x')).filter(Boolean)).size, label: 'tamanhos'},
    {value: new Set(albums.map(album => album.category.trim().toLowerCase())).size, label: 'tipos de capa'},
  ].filter(fact => fact.value > 1);
  // A última frase do título fica em itálico ("A vida acontece. *O álbum fica.*"); o título vem do painel.
  const [lead, ...rest] = title.split(/(?<=[.!?])\s+/);
  const tail = rest.join(' ');
  const leadCount = lead.split(/\s+/).filter(Boolean).length;

  return <section className="zg-vitrine" aria-labelledby="hero-title">
    <div className="zg-vitrine-copy">
      {eyebrow && <p className="zg-vitrine-eyebrow zg-vt-in"><span className="zg-vitrine-dots" aria-hidden="true"><i/><i/><i/><i/><i/></span>{eyebrow}</p>}
      <h1 id="hero-title">{words(lead)}{tail && <> <em>{words(tail, leadCount)}</em></>}</h1>
      <p className="zg-vitrine-lead zg-vt-in">{description}</p>
      <div className="zg-vitrine-actions zg-vt-in">
        <Link className="button zg-button" href="/albuns">Criar meu álbum<ArrowRight size={18} strokeWidth={1.8} aria-hidden="true"/></Link>
        <a className="zg-vitrine-more" href="#colecoes">Ver a coleção<ArrowDown size={16} strokeWidth={1.8} aria-hidden="true"/></a>
      </div>
      {facts.length > 0 && <ul className="zg-vitrine-facts zg-vt-in" aria-label="O catálogo em números">
        {facts.map(fact => <li key={fact.label}><strong><HeroCount value={fact.value}/></strong><span>{fact.label}</span></li>)}
      </ul>}
    </div>

    {picked.length > 0 && <div className={'zg-vitrine-show is-' + picked.length}>
      {picked.map((album, index) => {
        const name = keepMeasure(shortProductName(album)), price = priceOf(album);
        return <Link key={album.id} href={'/albuns/' + album.id} className={'zg-vitrine-tile is-' + index} style={{'--i': index} as CSSProperties} aria-label={`Conhecer ${shortProductName(album)}, capa ${album.category}${price ? ', ' + price.charAt(0).toLowerCase() + price.slice(1) : ''}`}>
          <span className="zg-vitrine-photo">
            <Image src={album.imageUrl!} alt="" fill priority={index === 0} sizes={index === 0 ? '(max-width:900px) 92vw, 34vw' : '(max-width:900px) 46vw, 22vw'} unoptimized={!album.imageUrl!.startsWith('/')}/>
          </span>
          {index === 0
            ? <span className="zg-vitrine-card"><span><small>{album.category}</small><strong>{name}</strong>{price && <em>{price}</em>}</span><b aria-hidden="true"><ArrowUpRight size={20} strokeWidth={1.8}/></b></span>
            : <span className="zg-vitrine-chip">{album.category}<i aria-hidden="true">·</i><span>{name.replace(/^Álbum\s+/, '')}</span></span>}
        </Link>;
      })}
    </div>}
  </section>;
}
