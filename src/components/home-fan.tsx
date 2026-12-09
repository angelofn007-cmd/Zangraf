'use client';

import {useEffect, useRef} from 'react';
import Image from 'next/image';
import Link from 'next/link';
import {ArrowUpRight} from 'lucide-react';

/** `slot`: lugar no leque (0 esquerda, 1 meio, 2 direita), o mesmo escolhido no painel. */
type FanAlbum = {id: string; href: string; name: string; category: string; imageUrl?: string | null; slot?: number};

/** Três produtos (acessório, álbum e estojo) empilhados que se abrem em leque conforme a seção entra na tela. */
export function HomeFan({albums}: {albums: FanAlbum[]}) {
  const section = useRef<HTMLElement>(null);

  useEffect(() => {
    const root = section.current;
    if (!root) return;
    let frame = 0;
    const draw = () => {
      frame = 0;
      const screen = window.innerHeight, top = root.getBoundingClientRect().top;
      const t = Math.min(1, Math.max(0, (screen * 0.82 - top) / (screen * 0.6)));
      root.style.setProperty('--fan', (1 - (1 - t) ** 3).toFixed(4));
    };
    const queue = () => { if (!frame) frame = requestAnimationFrame(draw); };
    draw();
    window.addEventListener('scroll', queue, {passive: true});
    window.addEventListener('resize', queue);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', queue);
      window.removeEventListener('resize', queue);
    };
  }, []);

  if (!albums.length) return null;
  return <section ref={section} className="zg-fan" aria-label="Produtos em destaque">
    {albums.map((album, index) => <Link href={album.href} key={album.id} className={'zg-fan-card fan-' + (album.slot ?? index)}>
      <div>{album.imageUrl && <Image src={album.imageUrl} alt="" fill sizes="(max-width:760px) 74vw, 30vw" unoptimized={!album.imageUrl.startsWith('/')}/>}</div>
      <span><span><small className="zg-fan-kicker">{album.category}</small><strong>{album.name}</strong></span><ArrowUpRight size={20} aria-hidden="true"/></span>
    </Link>)}
  </section>;
}
