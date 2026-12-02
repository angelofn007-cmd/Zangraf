'use client';
import {useEffect, useState} from 'react';
import './album-loading.css';

const READY_EVENT = 'zg-album-ready';
type ReadyWindow = Window & {__zgAlbumReady?: boolean};

/** O editor avisa que o álbum já está na tela (ou que deu erro): a abertura sai na hora. */
export function signalAlbumReady() {
  if (typeof window === 'undefined') return;
  (window as ReadyWindow).__zgAlbumReady = true;
  window.dispatchEvent(new Event(READY_EVENT));
}

/** Uma folha do álbum: frente e verso com fotos nas cores da Zangraf. */
function Leaf({index}: {index: number}) {
  return <span className="alo-leaf" style={{'--n': index} as React.CSSProperties}>
    <span className="alo-face front"><i className="alo-ph a"/><i className="alo-ph b"/></span>
    <span className="alo-face back"><i className="alo-ph c"/></span>
  </span>;
}

/** O desenho (álbum que folheia sozinho + texto + faixa das cinco cores). Dura exatamente o carregamento. */
function AlbumLoadingArt({title, detail}: {title: string; detail: string}) {
  return <>
    <div className="alo-stage" aria-hidden="true">
      <span className="alo-glow"/>
      <div className="alo-book">
        <span className="alo-page left"><i className="alo-ph d"/><i className="alo-ph e"/></span>
        <span className="alo-page right"><i className="alo-ph f"/></span>
        {[0, 1, 2].map(n => <Leaf key={n} index={n}/>)}
        <span className="alo-spine"/>
      </div>
      <span className="alo-shadow"/>
    </div>
    <div className="alo-copy">
      <strong>{title}</strong>
      <span>{detail}</span>
      <span className="alo-rays" aria-hidden="true"><i/><i/><i/><i/><i/></span>
    </div>
  </>;
}

/**
 * Abertura do álbum no diagramador: cobre a tela só enquanto o editor e o álbum carregam.
 * Some com a íris da lente no instante em que o editor avisa que está pronto (sem tempo extra).
 * Carregamentos muito rápidos nem mostram o desenho (o conteúdo só aparece depois de 140 ms).
 */
export function AlbumLoadingOverlay() {
  const [state, setState] = useState<'loading' | 'leaving' | 'gone'>('loading');
  useEffect(() => {
    const win = window as ReadyWindow;
    let timer: number | undefined;
    const leave = () => {
      setState(current => current === 'loading' ? 'leaving' : current);
      const quick = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      timer = window.setTimeout(() => setState('gone'), quick ? 0 : 460);
    };
    if (win.__zgAlbumReady) leave();
    window.addEventListener(READY_EVENT, leave, {once: true});
    // Segurança: se o editor nunca avisar (erro inesperado), a abertura não prende a tela.
    const safety = window.setTimeout(leave, 25_000);
    return () => { window.removeEventListener(READY_EVENT, leave); window.clearTimeout(timer); window.clearTimeout(safety); win.__zgAlbumReady = false; };
  }, []);
  if (state === 'gone') return null;
  return <div className={'alo' + (state === 'leaving' ? ' is-leaving' : '')} role="status" aria-live="polite" aria-label="Abrindo seu álbum">
    <AlbumLoadingArt title="Abrindo seu álbum" detail="Separando as páginas e as fotos"/>
  </div>;
}

/** Mesma animação dentro da página (troca de páginas do site). */
export function AlbumLoadingInline({title = 'Virando a página', detail = 'Preparando sua próxima história'}: {title?: string; detail?: string}) {
  return <section className="alo alo-inline" role="status" aria-label={title}><AlbumLoadingArt title={title} detail={detail}/></section>;
}
