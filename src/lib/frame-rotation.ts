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
