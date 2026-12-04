'use client';

import {useEffect, useRef} from 'react';

const number = new Intl.NumberFormat('pt-BR');

/** Número que conta de zero até o valor quando o topo aparece (o HTML já vem com o valor final). */
export function HeroCount({value}: {value: number}) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const element = ref.current;
    if (!element || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let frame = 0;
    const run = () => {
      const start = performance.now(), length = 1500;
      const step = (time: number) => {
        const k = Math.min(1, (time - start) / length);
        element.textContent = number.format(Math.round(value * (1 - Math.pow(2, -10 * k))));
        if (k < 1) frame = requestAnimationFrame(step);
      };
      frame = requestAnimationFrame(step);
    };
    element.textContent = '0';
    // Espera a abertura do site terminar, como o resto do topo.
    const root = document.documentElement;
    let timer = 0;
    if (!root.classList.contains('zg-intro-play')) timer = window.setTimeout(run, 450);
    const watcher = new MutationObserver(() => {
      if (!root.classList.contains('zg-intro-play')) { watcher.disconnect(); timer = window.setTimeout(run, 450); }
    });
    if (root.classList.contains('zg-intro-play')) watcher.observe(root, {attributes: true, attributeFilter: ['class']});
    return () => { watcher.disconnect(); window.clearTimeout(timer); cancelAnimationFrame(frame); element.textContent = number.format(value); };
  }, [value]);
  return <span ref={ref}>{number.format(value)}</span>;
}
