'use client';
import {useEffect, useRef, useState, type CSSProperties, type PointerEvent} from 'react';
import {ChevronsLeftRight} from 'lucide-react';

// A mesma paisagem impressa em papel com brilho (esquerda) e fosco (direita).
// A luz segue o mouse ou o dedo: no brilho as lâmpadas viram manchas de reflexo, no fosco viram um véu leitoso.
// Foto: Philippe Wuyts, Unsplash (licença Unsplash).
const PHOTO = '/images/acabamento/paisagem.webp';

export function FinishPreview({gloss, matte, value, onPick}: {gloss: string; matte: string; value: string; onPick: (option: string) => void}) {
 const page = useRef<HTMLDivElement>(null);
 const drag = useRef(false);
 const idleTimer = useRef<number | undefined>(undefined);
 const [split, setSplit] = useState(50);
 const [light, setLight] = useState<{x: number; y: number} | null>(null);
 const [dragging, setDragging] = useState(false);

 // Ao escolher uma textura, a foto mostra mais daquele lado.
 useEffect(() => {
  if (value === gloss) setSplit(78);
  else if (value === matte) setSplit(22);
 }, [value, gloss, matte]);
 useEffect(() => () => window.clearTimeout(idleTimer.current), []);

 function place(event: PointerEvent<HTMLDivElement>) {
  const box = page.current?.getBoundingClientRect();
  if (!box) return null;
  const x = Math.min(1, Math.max(0, (event.clientX - box.left) / box.width));
  const y = Math.min(1, Math.max(0, (event.clientY - box.top) / box.height));
  window.clearTimeout(idleTimer.current);
  setLight({x, y});
  return x;
 }
 function rest() {
  window.clearTimeout(idleTimer.current);
  idleTimer.current = window.setTimeout(() => setLight(null), 1400);
 }

 const style = {'--split': split, ...(light ? {'--px': light.x, '--py': light.y} : {})} as CSSProperties;
 return <div className={'zp-finish' + (light ? ' is-live' : '') + (dragging ? ' is-drag' : '')} style={style}>
  <div
   className="zp-finish-stage"
   onPointerDown={event => {
    const x = place(event);
    if (x === null) return;
    drag.current = true;
    setDragging(true);
    setSplit(Math.round(x * 100));
    event.currentTarget.setPointerCapture(event.pointerId);
   }}
   onPointerMove={event => {
    const x = place(event);
    if (drag.current && x !== null) setSplit(Math.round(x * 100));
   }}
   onPointerUp={() => { drag.current = false; setDragging(false); rest(); }}
   onPointerCancel={() => { drag.current = false; setDragging(false); rest(); }}
   onPointerLeave={() => { if (!drag.current) rest(); }}
  >
   <div className="zp-finish-page" ref={page}>
    <div className="zp-finish-side is-gloss">
     <img src={PHOTO} alt="" draggable={false}/>
     <span className="zp-finish-glare"/>
     <span className="zp-finish-peel"/>
     <span className="zp-finish-lamps"><i/><i/><i/></span>
    </div>
    <div className="zp-finish-side is-matte">
     <img src={PHOTO} alt="" draggable={false}/>
     <span className="zp-finish-grain"/>
     <span className="zp-finish-veil"/>
    </div>
    <span className="zp-finish-line"><i><ChevronsLeftRight size={14} strokeWidth={2.4}/></i></span>
    <button type="button" className={'zp-finish-tag is-gloss' + (value === gloss ? ' is-on' : '')} onPointerDown={event => event.stopPropagation()} onClick={() => onPick(gloss)}>Brilho</button>
    <button type="button" className={'zp-finish-tag is-matte' + (value === matte ? ' is-on' : '')} onPointerDown={event => event.stopPropagation()} onClick={() => onPick(matte)}>Fosco</button>
   </div>
   <input className="zp-finish-range" type="range" min={0} max={100} value={split} aria-label="Comparar brilho e fosco" aria-valuetext={`${split}% brilho, ${100 - split}% fosco`} onChange={event => setSplit(Number(event.target.value))}/>
  </div>
  <p className="zp-finish-hint">Arraste para comparar. A luz acompanha o dedo ou o mouse.</p>
 </div>;
}
