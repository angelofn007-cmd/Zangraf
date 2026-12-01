'use client';
import {useEffect, useLayoutEffect, useRef, useState} from 'react';
import './studio-opening.css';

const KEY = 'zg-abrir-estudio';
/** Duração total; o CSS usa o mesmo relógio (os atrasos estão em segundos). */
const DURATION = 3100;

/** Marca que a próxima abertura do diagramador deve tocar a animação (depois do login ou ao escolher o álbum). */
export function markStudioOpening() {
  try { sessionStorage.setItem(KEY, String(Date.now())); } catch { /* sem armazenamento: só não anima */ }
}

/** Lê e apaga a marca. Vale por 10 minutos (tempo para entrar na conta ou confirmar o e-mail). */
function takeStudioOpening() {
  try {
    const value = Number(sessionStorage.getItem(KEY));
    sessionStorage.removeItem(KEY);
    return Number.isFinite(value) && Date.now() - value < 10 * 60 * 1000;
  } catch { return false; }
}

// useLayoutEffect no navegador (aparece antes da primeira pintura do estúdio); no servidor, nada.
const useBeforePaint = typeof window === 'undefined' ? useEffect : useLayoutEffect;

/**
 * Abertura do estúdio: um obturador com as cinco cores da Zangraf fecha e abre, um álbum se abre
 * e recebe três fotos, a faixa colorida carrega e a tela se abre em círculo, como a lente, revelando
 * o diagramador. Um clique pula. Quem prefere menos movimento não vê a animação.
 */
export function StudioOpening({name}: {name?: string}) {
  const [show, setShow] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  useBeforePaint(() => {
    if (!takeStudioOpening() || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    setShow(true);
    timer.current = window.setTimeout(() => setShow(false), DURATION);
    return () => window.clearTimeout(timer.current);
  }, []);
  if (!show) return null;
  const firstName = name?.trim().split(/\s+/)[0];
  return <div className="sop" onClick={() => setShow(false)} role="status" aria-label="Abrindo o estúdio">
    <div className="sop-stage" aria-hidden="true">
      <div className="sop-album">
        <span className="sop-page left"><i className="sop-photo p1"/></span>
        <span className="sop-page right"><i className="sop-photo p2"/><i className="sop-photo p3"/></span>
        <span className="sop-spine"/>
      </div>
      <div className="sop-shutter">{Array.from({length: 6}, (_, i) => <i key={i} style={{'--i': i} as React.CSSProperties}/>)}</div>
      <span className="sop-flash"/>
    </div>
    <div className="sop-copy">
      <strong>{firstName ? <>Tudo pronto, <em>{firstName}</em></> : <>Seu estúdio está <em>abrindo</em></>}</strong>
      <span>Preparando as páginas do seu álbum</span>
      <span className="sop-rays" aria-hidden="true"><i/><i/><i/><i/><i/></span>
    </div>
  </div>;
}
