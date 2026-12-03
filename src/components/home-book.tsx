'use client';

import {useEffect, useRef, useState, type ReactNode} from 'react';
import './home-book.css';

const STEPS = ['Escolha o álbum', 'Coloque suas fotos', 'Receba em casa'];

const PAGE = '/images/home-book/';

/** Trecho do caminho (de `from` a `to`) com começo e fim suaves. */
const part = (value: number, from: number, to: number) => {
  const t = Math.min(1, Math.max(0, (value - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

/** Topo da página inicial: o álbum abre e vira a página conforme a pessoa rola. */
export function HomeBook({children}: {children: ReactNode}) {
  const section = useRef<HTMLElement>(null);
  const scene = useRef<HTMLDivElement>(null);
  const [step, setStep] = useState(0);

  useEffect(() => {
    const root = section.current, book = scene.current;
    if (!root || !book) return;
    const still = matchMedia('(prefers-reduced-motion: reduce)');
    const flowing = matchMedia('(max-width:900px),(max-height:619px)');
    let frame = 0;
    const draw = () => {
      frame = 0;
      if (still.matches) {
        for (const name of ['--p-cover', '--p-page', '--p-shift', '--p-lay']) root.style.removeProperty(name);
        return;
      }
      const header = document.querySelector('.zg-header')?.clientHeight ?? 84;
      root.style.setProperty('--book-top', `${header}px`);
      const box = flowing.matches ? book.getBoundingClientRect() : root.getBoundingClientRect();
      // Preso na tela: do início ao fim da seção. Solto: do álbum inteiro visível até perto do topo.
      const start = Math.min(window.innerHeight - box.height, box.top + window.scrollY);
      const progress = flowing.matches
        ? (start - box.top) / Math.max(1, start - header)
        : (header - box.top) / Math.max(1, box.height - (window.innerHeight - header));
      const cover = part(progress, 0.04, 0.42);
      root.style.setProperty('--p-cover', cover.toFixed(4));
      root.style.setProperty('--p-shift', part(progress, 0.04, 0.36).toFixed(4));
      // A sombra da esquerda só aparece quando a capa já passou do meio.
      root.style.setProperty('--p-lay', part(cover, 0.5, 1).toFixed(4));
      root.style.setProperty('--p-page', part(progress, 0.54, 0.86).toFixed(4));
      setStep(progress < 0.24 ? 0 : progress < 0.7 ? 1 : 2);
    };
    const queue = () => { if (!frame) frame = requestAnimationFrame(draw); };
    // O álbum acompanha o mouse de leve (só com mouse de verdade).
    const tilt = (event: PointerEvent) => {
      if (event.pointerType !== 'mouse' || still.matches) return;
      book.style.setProperty('--mx', (event.clientX / window.innerWidth - 0.5).toFixed(3));
      book.style.setProperty('--my', (event.clientY / window.innerHeight - 0.5).toFixed(3));
    };
    draw();
    window.addEventListener('pointermove', tilt, {passive: true});
    window.addEventListener('scroll', queue, {passive: true});
    window.addEventListener('resize', queue);
    still.addEventListener('change', queue);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', queue);
      window.removeEventListener('pointermove', tilt);
      window.removeEventListener('resize', queue);
      still.removeEventListener('change', queue);
    };
  }, []);

  const face = (name: string, side: string) => <div className={`zg-face ${side}`}>
    {/* eslint-disable-next-line @next/next/no-img-element */}
    <img src={`${PAGE}${name}.webp`} alt="" width={720} height={720} draggable={false}/>
  </div>;

  return <section ref={section} className="zg-book-hero" aria-labelledby="hero-title">
    <div className="zg-book-stage">
      <div className="zg-book-copy">
        {children}
        <ol className="zg-book-steps">{STEPS.map((title, index) => <li key={title} className={index === step ? 'is-on' : undefined}>{title}</li>)}</ol>
      </div>
      <div ref={scene} className="zg-book-scene" role="img" aria-label="Álbum de casamento da Zangraf, com capa fotográfica e páginas que abrem por inteiro">
        <div className="zg-book" aria-hidden="true">
          <div className="zg-book-base">{face('lamina-2b', 'zg-face-front')}</div>
          <div className="zg-leaf zg-leaf-page">{face('lamina-1b', 'zg-face-front')}{face('lamina-2a', 'zg-face-back')}</div>
          <div className="zg-leaf zg-leaf-cover">{face('capa', 'zg-face-front')}{face('lamina-1a', 'zg-face-back')}</div>
        </div>
      </div>
    </div>
  </section>;
}
