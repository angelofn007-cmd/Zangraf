import Image from 'next/image';
import Link from 'next/link';
import type {CSSProperties} from 'react';
import {ArrowDown, ArrowRight} from 'lucide-react';
import type {Product} from '@/lib/products';
import {HeroCount} from './hero-count';
import './home-hero.css';

const MEASURE = /(\d+(?:,\d+)?)\s*×\s*(\d+(?:,\d+)?)\s*cm/;
/** As fotos que saem da impressora, da esquerda para a direita (a do meio é a maior). */
const PRINTS = [
  {src: '/images/home-book/pagina-1a.webp', focus: '50% 55%'},
  {src: '/images/home-book/capa-casal.webp', focus: '50% 30%'},
  {src: '/images/home-book/pagina-2b.webp', focus: '62% 35%'},
];

/**
 * Entrada da página inicial (teste com as cores da HP): o título centralizado é "impresso" linha por linha por uma
 * cabeça de impressão nas cores da HP; embaixo, uma impressora solta três fotos e, por fim, os números do catálogo.
 * Só transform, opacity e clip-path; tudo espera a abertura do site e fica parado com movimento reduzido.
 */
export function HomeHero({albums, title}: {albums: Product[]; title: string}) {
  const facts = [
    {value: albums.length, label: 'modelos de álbum'},
    {value: new Set(albums.map(album => album.name.match(MEASURE)?.slice(1, 3).join('x')).filter(Boolean)).size, label: 'tamanhos'},
    {value: new Set(albums.map(album => album.category.trim().toLowerCase())).size, label: 'tipos de capa'},
  ].filter(fact => fact.value > 1);
  // Uma linha por frase ("A vida acontece." / "O álbum fica."); o ponto final de cada uma vira uma gota de tinta colorida.
  const lines = title.split(/(?<=[.!?])\s+/).filter(Boolean).slice(0, 3);

  return <section className="zg-press" aria-labelledby="hero-title">
    <div className="zg-press-glow" aria-hidden="true"/>
    <p className="zg-press-eyebrow zg-press-in"><span className="zg-press-dots" aria-hidden="true"><i/><i/><i/><i/><i/></span>Álbuns fotográficos</p>
    <h1 id="hero-title" className="zg-press-title">
      {lines.map((line, index) => {
        const end = /[.!?]$/.test(line) ? line.slice(-1) : '', body = end ? line.slice(0, -1) : line;
        return <span key={index} className="zg-press-row"><span className="zg-press-line" style={{'--l': index} as CSSProperties}>
          <span className="zg-press-ink">{body}{end && <b className={'zg-press-drop is-' + index}>{end}</b>}</span>
          <i className="zg-press-head" aria-hidden="true"/>
        </span></span>;
      })}
    </h1>
    <p className="zg-press-lead zg-press-in">Você monta online. Nós imprimimos e entregamos.</p>
    <div className="zg-press-actions zg-press-in">
      <Link className="zg-press-cta" href="/albuns">Criar meu álbum<ArrowRight size={18} strokeWidth={2} aria-hidden="true"/></Link>
      <a className="zg-press-more" href="#colecoes">Ver a coleção<ArrowDown size={16} strokeWidth={2} aria-hidden="true"/></a>
    </div>

    <div className="zg-press-printer">
      <div className="zg-press-machine zg-press-in">
        <span className="zg-press-brand"><Image src="/brand/hp-logo.png" alt="" width={26} height={26}/>Impresso em equipamentos HP</span>
        <span className="zg-press-slot" aria-hidden="true"><i className="zg-press-scan"/></span>
        <span className="zg-press-leds" aria-hidden="true"><i/><i/><i/></span>
      </div>
      <div className="zg-press-tray" aria-hidden="true">
        {PRINTS.map((print, index) => <span key={print.src} className={'zg-press-print is-' + index} style={{'--p': index} as CSSProperties}>
          <span className="zg-press-paper">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={print.src} alt="" width={1000} height={1000} decoding="async" fetchPriority={index === 1 ? 'high' : undefined} style={{objectPosition: print.focus}}/>
            {index === 1 && <span className="zg-press-bar"><i/><i/><i/><i/><i/></span>}
            <span className="zg-press-finder"/>
          </span>
        </span>)}
      </div>
    </div>

    {facts.length > 0 && <ul className="zg-press-facts zg-press-in" aria-label="O catálogo em números">
      {facts.map((fact, index) => <li key={fact.label} className={'is-' + index}><strong><HeroCount value={fact.value}/></strong><span>{fact.label}</span></li>)}
    </ul>}
  </section>;
}
