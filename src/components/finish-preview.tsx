'use client';
import {useEffect, useId, useRef, useState, type CSSProperties, type PointerEvent} from 'react';
import {ChevronDown, ChevronsLeftRight, CircleHelp} from 'lucide-react';

// A mesma lâmina, apoiada na mesa, impressa em papel com brilho (esquerda) e fosco (direita).
// No brilho a luz da sala vira reflexo (faixa da janela e manchas das lâmpadas); no fosco não há reflexo.
// Foto: Stan Jacobs, Unsplash (licença Unsplash).
const PHOTO = '/images/acabamento/paisagem.webp';

// A lâmina está inclinada em 3D; converte o ponto da tela para a posição dentro dela (0 a 1, da esquerda para a direita).
function pointOnPage(page: HTMLElement, clientX: number, clientY: number) {
 const parent = page.offsetParent as HTMLElement | null;
 if (!parent) return null;
 const box = parent.getBoundingClientRect();
 const width = page.offsetWidth, height = page.offsetHeight;
 const transform = getComputedStyle(page).transform;
 const m = new DOMMatrix(transform && transform !== 'none' ? transform : undefined);
 const x = clientX - (box.left + page.offsetLeft + width / 2);
 const y = clientY - (box.top + page.offsetTop + height / 2);
 const a = m.m11 - x * m.m14, b = m.m21 - x * m.m24, e = x * m.m44 - m.m41;
 const c = m.m12 - y * m.m14, d = m.m22 - y * m.m24, f = y * m.m44 - m.m42;
 const det = a * d - b * c;
 if (!det) return null;
 const u = (e * d - b * f) / det;
 return Math.min(1, Math.max(0, (u + width / 2) / width));
}

export function FinishPreview({gloss, matte, value, onPick}: {gloss: string; matte: string; value: string; onPick: (option: string) => void}) {
 const page = useRef<HTMLDivElement>(null);
 const drag = useRef(false);
 const [split, setSplit] = useState(() => value === gloss ? 78 : value === matte ? 22 : 50);
 // No celular, o arraste só começa quando o dedo anda para o lado (andar para cima/baixo rola a página).
 const touch = useRef<{x: number; y: number} | null>(null);
 // A foto da comparação só é baixada quando a pessoa abre o quadro pela primeira vez.
 const [seen, setSeen] = useState(false);
 const [dragging, setDragging] = useState(false);
 const [open, setOpen] = useState(false);
 const [reveal, setReveal] = useState<'' | 'jump' | 'sweep'>('');
 const panelId = useId();
 const revealTimers = useRef<number[]>([]);
 useEffect(() => () => revealTimers.current.forEach(timer => window.clearTimeout(timer)), []);

 // Ao escolher uma textura, a lâmina mostra mais daquele lado.
 useEffect(() => {
  if (value === gloss) setSplit(78);
  else if (value === matte) setSplit(22);
 }, [value, gloss, matte]);

 function follow(event: PointerEvent<HTMLDivElement>) {
  const x = page.current && pointOnPage(page.current, event.clientX, event.clientY);
  if (x !== null && x !== undefined) setSplit(Math.round(x * 100));
 }
 // A etiqueta some quando o lado dela fica estreito demais; escondida, não recebe clique nem foco.
 const glossOff = split < 28, matteOff = split > 72;
 // Ao abrir, a divisória atravessa a lâmina uma vez e para onde estava: o cliente já vê a diferença sem mexer.
 function toggle() {
  revealTimers.current.forEach(timer => window.clearTimeout(timer));
  revealTimers.current = [];
  if (open) { setOpen(false); setReveal(''); return; }
  setOpen(true);
  setSeen(true);
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const target = split;
  // Primeiro salta para a ponta sem animar; depois desliza de volta enquanto o quadro abre.
  setReveal('jump');
  setSplit(target <= 50 ? 100 : 0);
  revealTimers.current.push(window.setTimeout(() => { setReveal('sweep'); setSplit(target); }, 50));
  revealTimers.current.push(window.setTimeout(() => setReveal(''), 1900));
 }
 function stop() {
  drag.current = false;
  setDragging(false);
 }

 return <div className={'zp-finish' + (open ? ' is-open' : '') + (dragging || reveal === 'jump' ? ' is-drag' : '') + (reveal === 'sweep' ? ' is-reveal' : '')} style={{'--split': split} as CSSProperties}>
  <button type="button" className="zp-finish-toggle" aria-expanded={open} aria-controls={panelId} onClick={toggle}>
   <span className="zp-finish-toggle-row"><CircleHelp size={17} strokeWidth={2.1} aria-hidden="true"/><span>Dúvida em qual textura escolher?</span></span>
   <ChevronDown className="zp-finish-arrow" size={18} strokeWidth={2.4} aria-hidden="true"/>
  </button>
  <div className="zp-finish-panel" id={panelId} inert={!open}><div className="zp-finish-panel-inner">
  <div
   className="zp-finish-stage"
   onPointerDown={event => {
    if (event.button !== 0) return;
    setReveal('');
    if (event.pointerType === 'touch') { touch.current = {x: event.clientX, y: event.clientY}; return; }
    drag.current = true;
    setDragging(true);
    follow(event);
    event.currentTarget.setPointerCapture(event.pointerId);
   }}
   onPointerMove={event => {
    const start = touch.current;
    if (start) {
     const dx = Math.abs(event.clientX - start.x), dy = Math.abs(event.clientY - start.y);
     if (dx < 6 && dy < 6) return;
     touch.current = null;
     if (dy >= dx) return;
     drag.current = true;
     setDragging(true);
     event.currentTarget.setPointerCapture(event.pointerId);
    }
    if (drag.current) follow(event);
   }}
   onPointerUp={event => { if (touch.current) follow(event); touch.current = null; stop(); }}
   onPointerCancel={() => { touch.current = null; stop(); }}
  >
   <div className="zp-finish-page" ref={page}>
    <div className="zp-finish-side is-gloss">
     <div className="zp-finish-photo">{seen && <img src={PHOTO} alt="" draggable={false}/>}</div>
     <span className="zp-finish-window"/>
     <span className="zp-finish-lamps"><i/><i/></span>
    </div>
    <div className="zp-finish-side is-matte">
     <div className="zp-finish-photo">{seen && <img src={PHOTO} alt="" draggable={false}/>}</div>
     <span className="zp-finish-grain"/>
    </div>
    <span className="zp-finish-line"><i><ChevronsLeftRight size={14} strokeWidth={2.4}/></i></span>
    <button type="button" className={'zp-finish-tag is-gloss' + (value === gloss ? ' is-on' : '') + (glossOff ? ' is-off' : '')} tabIndex={glossOff ? -1 : undefined} aria-hidden={glossOff || undefined} onPointerDown={event => event.stopPropagation()} onClick={() => onPick(gloss)}>Brilho</button>
    <button type="button" className={'zp-finish-tag is-matte' + (value === matte ? ' is-on' : '') + (matteOff ? ' is-off' : '')} tabIndex={matteOff ? -1 : undefined} aria-hidden={matteOff || undefined} onPointerDown={event => event.stopPropagation()} onClick={() => onPick(matte)}>Fosco</button>
   </div>
   <input className="zp-finish-range" type="range" min={0} max={100} value={split} aria-label="Comparar brilho e fosco" aria-valuetext={`${split}% brilho, ${100 - split}% fosco`} onChange={event => setSplit(Number(event.target.value))}/>
  </div>
  <p className="zp-finish-hint">Arraste para comparar.</p>
  </div></div>
 </div>;
}
