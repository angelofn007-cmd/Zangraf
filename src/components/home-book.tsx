'use client';

import {useEffect, useRef, useState, type ReactNode} from 'react';
import './home-book.css';

const STEPS = ['Escolha o álbum', 'Coloque suas fotos', 'Receba em casa'];

const clamp = (value: number) => Math.min(1, Math.max(0, value));
/** Trecho do caminho (de `from` a `to`) com começo e fim bem suaves. */
const part = (value: number, from: number, to: number) => {
  const t = clamp((value - from) / (to - from));
  return t * t * t * (t * (t * 6 - 15) + 10);
};

/** Um lado de uma página. `shade` é a sombra que escurece a página enquanto ela vira. */
function Face({photo, side}: {photo: string; side: 'front' | 'back'}) {
  return <div className={`zg-face zg-face-${side}`}>
    {/* eslint-disable-next-line @next/next/no-img-element */}
    <img src={`/images/home-book/${photo}.webp`} alt="" width={1000} height={1000} decoding="async" draggable={false}/>
    <i data-shade/>
  </div>;
}

/** As bordas que dão espessura a uma folha rígida. */
const Edges = () => <><b className="zg-edge zg-edge-fore"/><b className="zg-edge zg-edge-top"/><b className="zg-edge zg-edge-bottom"/></>;

/**
 * Topo da página inicial: o álbum abre e vira a página conforme a pessoa rola.
 * Cada quadro só muda transform e opacity (o que a placa de vídeo faz sozinha), e o movimento
 * persegue a rolagem com suavidade: a roda do mouse anda aos saltos, o álbum não.
 */
export function HomeBook({children}: {children: ReactNode}) {
  const section = useRef<HTMLElement>(null);
  const scene = useRef<HTMLDivElement>(null);
  const [step, setStep] = useState(0);

  useEffect(() => {
    const root = section.current, stage = scene.current;
    const find = (selector: string) => stage?.querySelector<HTMLElement>(selector) ?? null;
    const book = find('.zg-book'), cover = find('.zg-leaf-cover'), page = find('.zg-leaf-page');
    const shadowLeft = find('.zg-shadow-left'), castRight = find('.zg-cast');
    const steps = root?.querySelector<HTMLElement>('.zg-book-steps') ?? null;
    if (!root || !stage || !book || !cover || !page || !shadowLeft || !castRight) return;
    const coverShades = cover.querySelectorAll<HTMLElement>('[data-shade]');
    const pageShades = page.querySelectorAll<HTMLElement>('[data-shade]');
    const still = matchMedia('(prefers-reduced-motion: reduce)');
    const flowing = matchMedia('(max-width:900px),(max-height:619px)');

    // Medidas guardadas: só são refeitas quando o tamanho muda, nunca durante a rolagem.
    let start = 0, length = 1;
    const measure = () => {
      const header = document.querySelector<HTMLElement>('.zg-header')?.offsetHeight ?? 84;
      root.style.setProperty('--book-top', `${header}px`);
      const scroll = window.scrollY, view = window.innerHeight;
      if (flowing.matches) {
        // Solto: abre do momento em que o álbum está inteiro na tela até chegar perto do topo.
        const box = stage.getBoundingClientRect(), top = box.top + scroll;
        start = Math.max(0, top + box.height - view);
        length = Math.max(1, top - header - start);
      } else {
        const box = root.getBoundingClientRect();
        start = box.top + scroll - header;
        length = Math.max(1, box.height - (view - header));
      }
    };
    const wanted = () => still.matches ? 0.48 : clamp((window.scrollY - start) / length);

    const draw = (progress: number, mx: number, my: number) => {
      const opening = part(progress, 0.03, 0.44), turning = part(progress, 0.54, 0.9);
      // As marcas da prova fecham no álbum enquanto ele abre; a linha dos passos se preenche com a rolagem.
      stage.style.setProperty('--open', opening.toFixed(3));
      steps?.style.setProperty('--f1', clamp(progress / 0.24).toFixed(3));
      steps?.style.setProperty('--f2', clamp((progress - 0.24) / 0.48).toFixed(3));
      book.classList.toggle('is-closed', opening < 0.0005);
      const open = part(progress, 0.03, 0.38);
      book.style.transform = `translateX(${(open - 1) * 25}%) rotateX(${(10 + open * 8 - my * 6).toFixed(3)}deg) rotateY(${((1 - open) * 24 + mx * 9).toFixed(3)}deg) rotateZ(${((1 - open) * -2).toFixed(3)}deg)`;
      cover.style.transform = `rotateY(${(opening * -180).toFixed(3)}deg)`;
      page.style.transform = `rotateY(${(turning * -180).toFixed(3)}deg)`;
      // Mais escuro quando a folha está de pé; a da direita ganha a sombra da folha que passa por cima.
      const coverUp = Math.sin(opening * Math.PI), pageUp = Math.sin(turning * Math.PI);
      for (const shade of coverShades) shade.style.opacity = (coverUp * 0.5).toFixed(3);
      for (const shade of pageShades) shade.style.opacity = (pageUp * 0.42).toFixed(3);
      castRight.style.opacity = (pageUp * 0.5).toFixed(3);
      shadowLeft.style.opacity = part(opening, 0.5, 1).toFixed(3);
      setStep(progress < 0.24 ? 0 : progress < 0.72 ? 1 : 2);
    };

    let frame = 0, last = 0, now = 0, mx = 0, my = 0, mouseX = 0, mouseY = 0;
    const tick = (time: number) => {
      const dt = Math.min(0.05, last ? (time - last) / 1000 : 1 / 60);
      last = time;
      const target = wanted();
      const follow = still.matches ? 1 : 1 - Math.exp(-dt * 10), lean = 1 - Math.exp(-dt * 6);
      now += (target - now) * follow;
      mx += (mouseX - mx) * lean;
      my += (mouseY - my) * lean;
      const settled = Math.abs(target - now) < 0.0004 && Math.abs(mouseX - mx) < 0.002 && Math.abs(mouseY - my) < 0.002;
      if (settled) { now = target; mx = mouseX; my = mouseY; }
      draw(now, mx, my);
      // Parado, não gasta nada: só volta a desenhar na próxima rolagem ou movimento do mouse.
      frame = settled ? 0 : requestAnimationFrame(tick);
      if (settled) last = 0;
    };
    const wake = () => { if (!frame) frame = requestAnimationFrame(tick); };
    const resize = () => { measure(); wake(); };
    const lean = (event: PointerEvent) => {
      if (event.pointerType !== 'mouse' || still.matches || window.scrollY > start + length + window.innerHeight) return;
      mouseX = event.clientX / window.innerWidth - 0.5;
      mouseY = event.clientY / window.innerHeight - 0.5;
      wake();
    };

    measure();
    now = wanted();
    draw(now, 0, 0);
    // Deixa as fotos prontas antes da primeira virada, para ela não engasgar.
    for (const image of stage.querySelectorAll('img')) image.decode?.().catch(() => undefined);
    const observer = new ResizeObserver(resize);
    observer.observe(root);
    window.addEventListener('scroll', wake, {passive: true});
    window.addEventListener('resize', resize);
    window.addEventListener('pointermove', lean, {passive: true});
    still.addEventListener('change', resize);
    flowing.addEventListener('change', resize);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener('scroll', wake);
      window.removeEventListener('resize', resize);
      window.removeEventListener('pointermove', lean);
      still.removeEventListener('change', resize);
      flowing.removeEventListener('change', resize);
    };
  }, []);

  return <section ref={section} className="zg-book-hero" aria-labelledby="hero-title">
    <div className="zg-book-stage">
      <div className="zg-book-copy">{children}</div>
      <div ref={scene} className="zg-book-scene zg-rise" role="img" aria-label="Álbum de casamento da Zangraf, com capa fotográfica e páginas que abrem por inteiro">
        {/* Prova de gráfica: mesa de luz com grade, marcas de corte e de registro e a barra de cor da marca. */}
        <div className="zg-proof" aria-hidden="true">
          <i className="zg-proof-crop is-tl"/><i className="zg-proof-crop is-tr"/><i className="zg-proof-crop is-bl"/><i className="zg-proof-crop is-br"/>
          <i className="zg-proof-reg is-left"/><i className="zg-proof-reg is-right"/>
          <span className="zg-proof-bar"><i/><i/><i/><i/><i/></span>
        </div>
        <div className="zg-book is-closed" aria-hidden="true">
          <div className="zg-shadow zg-shadow-left"/><div className="zg-shadow zg-shadow-right"/>
          <div className="zg-block">
            <b className="zg-spine"/><Edges/>
            <Face photo="pagina-2b" side="front"/><i className="zg-cast"/>
          </div>
          <div className="zg-hinge">
            <div className="zg-leaf zg-leaf-page"><Face photo="pagina-1b" side="front"/><Face photo="pagina-2a" side="back"/><Edges/></div>
            <div className="zg-leaf zg-leaf-cover"><Face photo="capa-casal" side="front"/><Face photo="pagina-1a" side="back"/><Edges/></div>
          </div>
        </div>
      </div>
      {/* Os três passos acompanham o álbum: fechado (escolha), abrindo (fotos) e folheando (entrega). */}
      <ol className="zg-book-steps zg-rise" aria-label="Como funciona">{STEPS.map((title, index) => <li key={title} className={index === step ? 'is-on' : index < step ? 'is-done' : undefined} aria-current={index === step ? 'step' : undefined}><span>{title}</span></li>)}</ol>
    </div>
  </section>;
}
