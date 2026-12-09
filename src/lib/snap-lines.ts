import type {CoverMargins} from './cover-production';

/**
 * Travas invisíveis do diagramador: ao arrastar uma foto ou caixa de texto, ela "gruda" quando chega perto
 * de uma destas linhas. Valores em fração da área inteira (0 a 1).
 * - `x` / `y`: o centro do objeto trava na linha (meio da página, meio da lâmina, meio do dorso…).
 * - `edgeX`: a borda do objeto trava na linha (fim da debruagem da capa Anti-Risco).
 */
export type SnapLines={x:number[];y:number[];edgeX?:number[]};

/** Lâmina: meio da página da esquerda, meio da lâmina (dobra) e meio da página da direita; e o meio na altura. */
export function spreadSnapLines(fold:boolean):SnapLines{
 return fold?{x:[.25,.5,.75],y:[.5]}:{x:[.5],y:[.5]};
}

/**
 * Capa inteira (verso + dorso + frente): meio do verso, meio do dorso e meio da frente, contando só a parte
 * que aparece (sem a margem que dobra para dentro). Anti-Risco ganha ainda as duas bordas da debruagem.
 */
export function coverSnapLines({widthMm,heightMm,bleedMm,margins,wrap,spineMm,hingeMm=0}:{widthMm:number;heightMm:number;bleedMm:number;margins?:CoverMargins;wrap:boolean;spineMm:number;hingeMm?:number}):SnapLines{
 const inset=(mm=0,size:number)=>Math.max(0,mm-bleedMm)/size;
 const left=inset(margins?.leftMm,widthMm),right=1-inset(margins?.rightMm,widthMm);
 const top=inset(margins?.topMm,heightMm),bottom=1-inset(margins?.bottomMm,heightMm);
 const y=[(top+bottom)/2];
 if(!wrap)return {x:[(left+right)/2],y};
 const half=spineMm/2/widthMm;
 const lines:SnapLines={x:[(left+.5-half)/2,.5,(.5+half+right)/2],y};
 if(hingeMm>0){const edge=half+hingeMm/widthMm;lines.edgeX=[.5-edge,.5+edge];}
 return lines;
}

/**
 * Nova posição (início) de um objeto de tamanho `size` numa direção, travada na linha mais próxima.
 * `range` é a distância máxima (na mesma unidade) para a trava pegar; fora dela, devolve a posição como veio.
 */
export function snapStart(start:number,size:number,centers:number[],edges:number[]|undefined,range:number):number{
 return snapAxis(start,size,centers,edges,range).start;
}
/** Igual a `snapStart`, e diz também em qual linha travou (para mostrar a guia na tela). */
export function snapAxis(start:number,size:number,centers:number[],edges:number[]|undefined,range:number):{start:number;line?:number}{
 let best:{start:number;line?:number}={start},gap=range;
 const tryLine=(line:number,anchor:number)=>{const d=Math.abs(line-anchor);if(d<=gap){gap=d;best={start:start+(line-anchor),line};}};
 for(const line of centers)tryLine(line,start+size/2);
 for(const line of edges||[]){tryLine(line,start);tryLine(line,start+size);}
 return best;
}
