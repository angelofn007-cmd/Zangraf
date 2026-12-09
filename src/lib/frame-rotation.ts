/**
 * Giro do quadro de foto (como no Excel): o quadro gira em volta do próprio centro, de 0 a 360°,
 * com uma leve trava em 0°, 90°, 180° e 270°.
 */

/** Distância, em graus, para a trava puxar o giro para 0°, 90°, 180° ou 270°. */
export const ROTATION_SNAP=6;

/** Ângulo entre 0 e 360 (sem incluir 360), com uma casa decimal. */
export function normalizeRotation(deg:number):number{
 if(!Number.isFinite(deg))return 0;
 const n=Math.round((((deg%360)+360)%360)*10)/10;
 return n>=360?0:n;
}

/** Giro com a trava nos ângulos retos; com `step` (Shift), anda de 15 em 15. */
export function snapRotation(deg:number,step=false):number{
 const n=normalizeRotation(deg);
 if(step)return normalizeRotation(Math.round(n/15)*15);
 for(const right of [0,90,180,270,360])if(Math.abs(n-right)<=ROTATION_SNAP)return normalizeRotation(right);
 return n;
}

/** Ângulo do ponteiro em volta do centro: 0° em cima, crescendo no sentido do relógio (tela com y para baixo). */
export function pointerAngle(cx:number,cy:number,px:number,py:number):number{
 return Math.atan2(px-cx,-(py-cy))*180/Math.PI;
}

/** Leva um deslocamento da tela para dentro do quadro girado (para enquadrar e redimensionar na direção certa). */
export function unrotateDelta(dx:number,dy:number,deg=0):{dx:number;dy:number}{
 if(!deg)return {dx,dy};
 const a=deg*Math.PI/180,c=Math.cos(a),s=Math.sin(a);
 return {dx:dx*c+dy*s,dy:-dx*s+dy*c};
}

type Rect={x:number;y:number;w:number;h:number};
/**
 * Quadro girado e redimensionado: o canto (ou lado) oposto à alça continua parado na tela.
 * `before` e `after` em fração da área; `width`/`height` é o tamanho da área (qualquer unidade, a mesma nos dois eixos).
 */
export function keepAnchor(before:Rect,after:Rect,handle:string,deg:number,width:number,height:number):Rect{
 if(!deg)return after;
 const ax=handle.includes('w')?1:0,ay=handle.includes('n')?1:0;
 const a=deg*Math.PI/180,c=Math.cos(a),s=Math.sin(a);
 const turn=(x:number,y:number)=>({x:x*c-y*s,y:x*s+y*c});
 const screen=(r:Rect)=>{const cx=(r.x+r.w/2)*width,cy=(r.y+r.h/2)*height;const p=turn((r.x+ax*r.w)*width-cx,(r.y+ay*r.h)*height-cy);return {x:cx+p.x,y:cy+p.y};};
 const want=screen(before),got=screen(after);
 return {...after,x:after.x+(want.x-got.x)/width,y:after.y+(want.y-got.y)/height};
}

/**
 * Área onde a foto é desenhada num quadro girado (antes de girar, em volta do centro do quadro visível `trim`).
 * Girado 90°, 180° ou 270°, o quadro pode encostar na borda da página: do lado que encosta (depois de girar),
 * a foto continua pela sangria, como num quadro reto. Em outros ângulos nada fica rente à borda: só o quadro.
 * `pageW`/`pageH`: área inteira sem sangria, na mesma unidade de `trim`.
 */
export function rotatedImageBox(trim:Rect,deg:number,pageW:number,pageH:number,bleed:number):Rect{
 const turn=normalizeRotation(deg),q=Math.round(turn/90)%4;
 if(Math.abs(turn-Math.round(turn/90)*90)>.01||bleed<=0)return trim;
 const cx=trim.x+trim.w/2,cy=trim.y+trim.h/2,odd=q%2===1;
 const bw=odd?trim.h:trim.w,bh=odd?trim.w:trim.h,bx=cx-bw/2,by=cy-bh/2,eps=.01;
 // Quanto o quadro já girado vai do centro até cada lado da página (com a sangria onde encosta na borda).
 const pl=bw/2+(bx<=eps?bleed:0),pr=bw/2+(bx+bw>=pageW-eps?bleed:0),pt=bh/2+(by<=eps?bleed:0),pb=bh/2+(by+bh>=pageH-eps?bleed:0);
 // De volta ao quadro antes de girar (no sentido do relógio): em 90°, o topo do quadro aponta para a direita da página, etc.
 const [t,r,b,l]=q===0?[pt,pr,pb,pl]:q===1?[pr,pb,pl,pt]:q===2?[pb,pl,pt,pr]:[pl,pt,pr,pb];
 return {x:cx-l,y:cy-t,w:l+r,h:t+b};
}
