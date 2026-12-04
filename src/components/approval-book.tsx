'use client';
import React, {useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode} from 'react';
import {Box, ChevronLeft, ChevronRight, Rotate3d} from 'lucide-react';
import type {PhotoBox} from '@/lib/approval';
import type {BookPlan, BookStop} from '@/lib/approval-album';
import './approval-book.css';

/*
 * Álbum do cliente, igual ao 3D do Diagramador, mas feito só das prévias (imagens prontas):
 * capa fechada → abre → lâminas → verso fechado; e a vista 4D (álbum fechado girando).
 * Para ficar fluido: a imagem da próxima parada é decodificada antes da virada, a virada é montada parada
 * e só solta dois quadros depois, e tudo que se move anima só transform/opacity.
 */

const decoded = new Set<string>();
function decode(src: string): Promise<void> {
  if (!src || decoded.has(src)) return Promise.resolve();
  const img = new Image(); img.decoding = 'async'; img.src = src;
  return img.decode().then(() => { decoded.add(src); }, () => undefined);
}
type IdleWindow = Window & {requestIdleCallback?: (cb: () => void, options?: {timeout: number}) => number};
const whenIdle = (cb: () => void) => { const w = window as IdleWindow; if (w.requestIdleCallback) w.requestIdleCallback(cb, {timeout: 1500}); else window.setTimeout(cb, 150); };
const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Um pedaço da imagem, na largura [from, to] (frente, verso ou dorso da capa inteira). */
export function Crop({src, from = 0, to = 1}: {src: string; from?: number; to?: number}) {
  const width = to - from;
  // eslint-disable-next-line @next/next/no-img-element
  return <div className="ab-crop"><img src={src} alt="" draggable={false} decoding="async" style={from > 0 || to < 1 ? {width: `${100 / width}%`, left: `${-from / width * 100}%`} : undefined}/></div>;
}

export function ApprovalAlbum({plan, image, stop, onStop, request, locked, overlay, labels}: {
  plan: BookPlan;
  /** Endereço da prévia na posição `pos` da lista de páginas. */
  image: (pos: number) => string;
  stop: number;
  /** A virada terminou nesta parada. */
  onStop: (stop: number) => void;
  /** Pedido de ir a uma parada (miniaturas); a chave repete o pedido. */
  request?: {to: number; key: number} | null;
  /** Escolhendo a foto: sem folhear pelo gesto nem pelo teclado. */
  locked?: boolean;
  /** O que vai por cima da página parada (números das fotos). */
  overlay?: ReactNode;
  labels: {prev: string; next: string};
}) {
  const {stops} = plan;
  const [turn, setTurn] = useState<{to: number; dir: 1 | -1; ready?: boolean} | null>(null);
  const turning = useRef(false), sheet = useRef<HTMLDivElement>(null), swipe = useRef<{x: number; y: number} | null>(null);
  const src = useCallback((s?: BookStop) => s && s.pos !== null ? image(s.pos) : '', [image]);

  const go = useCallback(async (to: number) => {
    if (turning.current || to === stop || !stops[to]) return;
    if (reducedMotion()) { onStop(to); return; }
    turning.current = true;
    // A imagem do destino já decodificada: a folha não para no meio esperando por ela.
    await Promise.race([decode(src(stops[to])), new Promise(resolve => window.setTimeout(resolve, 400))]);
    setTurn({to, dir: to > stop ? 1 : -1});
  }, [stop, stops, src, onStop]);
  const goRef = useRef(go);
  useEffect(() => { goRef.current = go; });
  useEffect(() => { if (request) void goRef.current(request.to); }, [request]);

  // Enquanto a pessoa olha, as paradas vizinhas ficam prontas para a próxima virada.
  useEffect(() => {
    const near = [stop + 1, stop - 1, stop + 2].map(i => src(stops[i])).filter(Boolean);
    whenIdle(() => { void near.reduce((chain, url) => chain.then(() => decode(url)), Promise.resolve()); });
  }, [stop, stops, src]);

  const kind = (i: number) => stops[i]?.kind;
  const coverTurn = !!turn && (kind(stop) !== 'spread' || kind(turn.to) !== 'spread');
  const turnMs = coverTurn ? 1000 : 740;
  // Monta a virada parada e só solta o movimento dois quadros depois, com a folha já desenhada.
  const armed = !!turn && !turn.ready;
  useEffect(() => {
    if (!armed) return;
    let second = 0;
    const first = requestAnimationFrame(() => { second = requestAnimationFrame(() => setTurn(t => t && {...t, ready: true})); });
    return () => { cancelAnimationFrame(first); cancelAnimationFrame(second); };
  }, [armed]);
  const ready = !!turn?.ready, target = turn?.to;
  useEffect(() => {
    if (!ready || target === undefined) return;
    // A folha fica de lado (90°) em 36,7% da virada de página e em 46,4% da virada da capa (curvas do CSS).
    const flip = window.setTimeout(() => sheet.current?.classList.add('is-flipped'), turnMs * (coverTurn ? .464 : .367));
    const end = window.setTimeout(() => { onStop(target); setTurn(null); turning.current = false; }, turnMs);
    return () => { window.clearTimeout(flip); window.clearTimeout(end); };
  }, [ready, target, turnMs, coverTurn, onStop]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (locked || (event.target as HTMLElement)?.closest?.('input,textarea,dialog')) return;
      if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') { event.preventDefault(); void goRef.current(stop + (event.key === 'ArrowRight' ? 1 : -1)); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [locked, stop]);

  const shown = turn?.ready ? turn.to : stop;
  const shift = kind(shown) === 'front' ? -25 : kind(shown) === 'back' ? 25 : 0;
  const closedSide = kind(stop) === 'front' || (turn && kind(turn.to) === 'front') ? 'front' : kind(stop) === 'back' || (turn && kind(turn.to) === 'back') ? 'back' : undefined;
  const closedAnim = !turn ? undefined : kind(stop) !== 'spread' ? 'out' : 'in';

  const cover = (s: BookStop) => s.pos === null ? <div className="ab-plain"/> : <Crop src={src(s)} from={s.from} to={s.to}/>;
  const half = (i: number, side: 'left' | 'right'): ReactNode => {
    const s = stops[i], key = `${i}-${side}`;
    if (!s) return null;
    if (s.kind === 'front') return side === 'right' ? <div key={key} className="ab-half right is-cover">{cover(s)}</div> : <div key={key} className="ab-half left is-empty"/>;
    if (s.kind === 'back') return side === 'left' ? <div key={key} className="ab-half left is-cover">{cover(s)}</div> : <div key={key} className="ab-half right is-empty"/>;
    // eslint-disable-next-line @next/next/no-img-element
    return <div key={key} className={`ab-half ${side}`}><img className="ab-spread" src={src(s)} alt="" draggable={false} decoding="async"/></div>;
  };

  return <div className="ap-stage ab-stage"
    onPointerDown={e => { swipe.current = locked ? null : {x: e.clientX, y: e.clientY}; }}
    onPointerUp={e => {
      const start = swipe.current; swipe.current = null;
      if (!start || turn) return;
      const dx = e.clientX - start.x, dy = e.clientY - start.y;
      if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy)) void go(stop + (dx < 0 ? 1 : -1));
      // Um toque na capa fechada abre o álbum.
      else if (Math.abs(dx) < 8 && Math.abs(dy) < 8 && kind(stop) === 'front' && (e.target as HTMLElement).closest('.ab-half.is-cover')) void go(stop + 1);
    }}
    onPointerCancel={() => { swipe.current = null; }} onDragStart={e => e.preventDefault()}>
    <button type="button" className="ap-arrow prev" aria-label={labels.prev} disabled={stop === 0 || !!turn} onClick={() => void go(stop - 1)}><ChevronLeft size={26}/></button>
    <div className="ap-book" style={{'--ratio': plan.spreadRatio} as CSSProperties}>
      <div data-side={closedSide} data-turn={coverTurn ? (kind(stop) !== 'spread' ? 'open' : 'close') : undefined}
        className={'ab-book' + (closedSide && !turn ? ' is-closed' : '') + (coverTurn ? ' is-cover-turn' : '') + (armed ? ' is-arming' : '')}
        style={{'--turn-ms': `${turnMs}ms`, '--shift': `${shift}%`, aspectRatio: plan.spreadRatio} as CSSProperties} aria-busy={!!turn}>
        {closedSide && <span className="ab-block" data-anim={closedAnim} aria-hidden="true"/>}
        {/* Sempre as duas metades no mesmo lugar: a página que fica parada não é redesenhada ao virar. */}
        {half(!turn || turn.dir === -1 ? (turn ? turn.to : stop) : stop, 'left')}
        {half(!turn ? stop : turn.dir === 1 ? turn.to : stop, 'right')}
        {turn && <div ref={sheet} className={`ab-sheet ${turn.dir === 1 ? 'forward' : 'backward'}`} key={`sheet-${stop}-${turn.to}`}>
          <i className="ab-sheet-shadow" aria-hidden="true"/>
          <div className="ab-face front">{half(stop, turn.dir === 1 ? 'right' : 'left')}</div>
          <div className="ab-face back">{half(turn.to, turn.dir === 1 ? 'left' : 'right')}</div>
        </div>}
        {!turn && overlay && <div className="ab-overlay" data-kind={kind(stop)}>{overlay}</div>}
        {closedSide && <span className="ab-spine-foot" data-anim={closedAnim} aria-hidden="true"/>}
      </div>
    </div>
    <button type="button" className="ap-arrow next" aria-label={labels.next} disabled={stop === stops.length - 1 || !!turn} onClick={() => void go(stop + 1)}><ChevronRight size={26}/></button>
  </div>;
}

/** Cor média da borda (margem de segurança) de um pedaço da imagem: a cor das placas no 4D. */
function useEdgeColor(src: string, from: number, to: number, outerLeft: boolean) {
  const [color, setColor] = useState<string>();
  useEffect(() => {
    if (!src) return;
    let active = true;
    whenIdle(() => {
      const img = new Image(); img.src = src;
      img.decode().then(() => {
        if (!active) return;
        const w = 48, h = Math.max(8, Math.round(w * img.naturalHeight / (img.naturalWidth * (to - from))));
        const canvas = document.createElement('canvas'); canvas.width = w; canvas.height = h;
        const ctx = canvas.getContext('2d', {willReadFrequently: true}); if (!ctx) return;
        ctx.drawImage(img, from * img.naturalWidth, 0, (to - from) * img.naturalWidth, img.naturalHeight, 0, 0, w, h);
        const data = ctx.getImageData(0, 0, w, h).data; let r = 0, g = 0, b = 0, n = 0;
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
          if (!(y < 2 || y >= h - 2 || (outerLeft ? x < 2 : x >= w - 2))) continue;
          const i = (y * w + x) * 4; r += data[i]; g += data[i + 1]; b += data[i + 2]; n++;
        }
        if (n) setColor(`rgb(${Math.round(r / n)},${Math.round(g / n)},${Math.round(b / n)})`);
      }).catch(() => undefined);
    });
    return () => { active = false; };
  }, [src, from, to, outerLeft]);
  return color;
}

const SLICES = 14, ARC = 74 * Math.PI / 180;
/**
 * Vista 4D: o álbum fechado inteiro (capa, lombada curva, verso, placas com espessura e o miolo),
 * girando com o arraste direto no transform (sem redesenhar a página). Só para olhar: as anotações ficam no 3D.
 */
export function ApprovalFourD({plan, image}: {plan: BookPlan; image: (pos: number) => string}) {
  const front = plan.stops.find(s => s.kind === 'front'), back = plan.stops.find(s => s.kind === 'back');
  const src = (s?: {pos: number | null}) => s && s.pos !== null ? image(s.pos) : '';
  const box = useRef<HTMLDivElement>(null), view = useRef<HTMLDivElement>(null);
  const pose = useRef({y: -90, x: -6}), drag = useRef<{px: number; py: number; y: number; x: number} | null>(null);
  const frontColor = useEdgeColor(src(front), front?.from ?? 0, front?.to ?? 1, false);
  const backColor = useEdgeColor(src(back), back?.from ?? 0, back?.to ?? 1, true);
  const board = frontColor || '#25261f';

  const place = (y: number, x: number) => {
    pose.current = {y, x}; const el = box.current; if (!el) return;
    el.style.transform = `rotateX(${x}deg) rotateY(${y}deg)`; el.style.setProperty('--ry', `${y}deg`);
  };
  // Entrada: sobe girando quase uma volta, passa um pouco do ponto e assenta de frente; depois flutua de leve.
  useEffect(() => {
    const el = box.current, stage = view.current; if (!el || !stage) return;
    const landed = () => stage.classList.add('is-landed');
    if (reducedMotion()) { landed(); return; }
    const frame = (y: number, ry: number, rx: number, scale: number) => ({transform: `translateY(${y}px) rotateX(${rx}deg) rotateY(${ry}deg) scale(${scale})`});
    el.classList.add('is-dragging');
    const anim = el.animate([
      {...frame(110, -400, -55, .45), easing: 'cubic-bezier(.25,.55,.35,1)'},
      {...frame(-24, -122, -14, 1.05), offset: .6, easing: 'cubic-bezier(.4,0,.4,1)'},
      {...frame(5, -80, -4, .99), offset: .82, easing: 'cubic-bezier(.3,0,.3,1)'},
      {...frame(0, -90, -6, 1)},
    ], {duration: 1500, easing: 'linear', fill: 'backwards'});
    anim.onfinish = () => { el.classList.remove('is-dragging'); landed(); };
    return () => anim.cancel();
  }, []);
  const end = () => { drag.current = null; box.current?.classList.remove('is-dragging'); view.current?.classList.remove('is-holding'); };

  const spineArt = plan.spine ? <Crop src={image(plan.spine.pos)} from={plan.spine.from} to={plan.spine.to}/> : <div className="ab-plain"/>;
  const step = ARC / SLICES, w = 2 * Math.sin(step / 2), total = w * SLICES, lift = 1 - Math.cos(ARC / 2), r = 2 * Math.sin(ARC / 2);
  return <div className="ab-4d">
    <div ref={view} className="ab-spine-view"
      onPointerDown={e => { drag.current = {px: e.clientX, py: e.clientY, ...pose.current}; e.currentTarget.setPointerCapture(e.pointerId); e.currentTarget.classList.add('is-holding'); box.current?.classList.add('is-dragging'); }}
      onPointerMove={e => { const d = drag.current; if (!d) return; place(d.y + (e.clientX - d.px) * .5, Math.max(-45, Math.min(30, d.x - (e.clientY - d.py) * .35))); }}
      onPointerUp={end} onPointerCancel={end}>
      <span className="ab-4d-glow" aria-hidden="true"/>
      <div className="ab-4d-float">
        <div ref={box} className="ab-spine-box" style={{'--s': plan.spineRatio, '--f': plan.faceRatio, '--board': board, '--board-back': backColor || board, '--ry': '-90deg', transform: 'rotateX(-6deg) rotateY(-90deg)'} as CSSProperties}>
          {Array.from({length: SLICES}, (_, i) => {
            const a = -ARC / 2 + (i + .5) * step, width = w / r, x = .5 + Math.sin(a) / r, z = (Math.cos(a) - Math.cos(ARC / 2)) / r;
            return <div key={i} className="ab-4d-slice" style={{'--x': x - width / 2, '--z': z, '--w': width, '--a': `${a}rad`} as CSSProperties}>
              <div style={{width: `${total / w * 100}%`, left: `${-i * 100}%`}}>{spineArt}</div>
            </div>;
          })}
          <i className="ab-4d-cap top" style={{'--lift': lift / r} as CSSProperties}/>
          <i className="ab-4d-cap bottom" style={{'--lift': lift / r} as CSSProperties}/>
          <div className="ab-spine-face front">{front && front.pos !== null ? <Crop src={src(front)} from={front.from} to={front.to}/> : <div className="ab-plain"/>}<i className="ab-4d-sheen" aria-hidden="true"/></div>
          <div className="ab-spine-face back">{back && back.pos !== null ? <Crop src={src(back)} from={back.from} to={back.to}/> : <div className="ab-plain"/>}</div>
          {['back', 'front'].map(side => <React.Fragment key={side}>
            <i className={`ab-4d-el board-in ${side}`}/><i className={`ab-4d-el board-top ${side}`}/><i className={`ab-4d-el board-bottom ${side}`}/><i className={`ab-4d-el board-fore ${side}`}/>
          </React.Fragment>)}
          <i className="ab-4d-el pages-top"/><i className="ab-4d-el pages-bottom"/><i className="ab-4d-el pages-fore"/>
        </div>
      </div>
      <span className="ab-4d-floor" aria-hidden="true"/>
      <span className="ab-4d-ring" aria-hidden="true"/>
    </div>
  </div>;
}

/** Chave 3D (folhear e anotar) / 4D (fechado, girando), com a bolinha amarela que desliza. */
export function ModeToggle({mode, onChange, disabled}: {mode: '3d' | '4d'; onChange: (mode: '3d' | '4d') => void; disabled?: boolean}) {
  return <div className="ab-mode" data-mode={mode} role="group" aria-label="Modo de visualização">
    <i className="ab-mode-knob" aria-hidden="true"/>
    <button type="button" aria-pressed={mode === '3d'} title="3D: folhear e anotar" disabled={disabled} onClick={() => onChange('3d')}><span key={mode === '3d' ? 'a' : 'b'} className="ab-mode-ico is-3d"><Box size={17}/></span>3D</button>
    <button type="button" aria-pressed={mode === '4d'} title="4D: o álbum fechado, girando" disabled={disabled} onClick={() => onChange('4d')}><span key={mode === '4d' ? 'c' : 'd'} className="ab-mode-ico is-4d"><Rotate3d size={17}/></span>4D</button>
  </div>;
}

/** Números das fotos (1 a 10) por cima da lâmina. No modo de escolha, cada foto vira um botão. */
export function PhotoNumbers({photos, marked, selected, picking, onPick, flash}: {
  photos: PhotoBox[];
  /** Fotos que já têm pedido. */
  marked?: Set<number>;
  selected?: number | null;
  picking?: boolean;
  onPick?: (n: number) => void;
  /** Foto que pisca (pedido clicado na lista do fotógrafo); a chave reinicia a piscada. */
  flash?: {n: number; key: number} | null;
}) {
  if (!photos.length) return null;
  return <div className={'ab-numbers' + (picking ? ' is-picking' : '')}>
    {photos.map(box => {
      const style = {left: `${box.x * 100}%`, top: `${box.y * 100}%`, width: `${box.w * 100}%`, height: `${box.h * 100}%`, '--i': box.n} as CSSProperties;
      const flashing = flash?.n === box.n;
      const state = (selected === box.n ? ' is-selected' : '') + (marked?.has(box.n) ? ' is-marked' : '') + (flashing ? ' is-flash' : '');
      return picking
        ? <button type="button" key={box.n} className={'ab-photo' + state} style={style} aria-label={`Foto ${box.n}`} onClick={() => onPick?.(box.n)}><b>{box.n}</b></button>
        : <span key={flashing ? `${box.n}-${flash!.key}` : box.n} className={'ab-photo' + state} style={style} aria-hidden="true"><b>{box.n}</b></span>;
    })}
  </div>;
}
