import type {ApprovalPage, PhotoBox} from './approval';

/**
 * Paradas do livro do cliente, na ordem do álbum de verdade: capa fechada (só a frente) → lâminas → verso fechado.
 * `pos` é a posição da imagem em `pages` (null: verso liso, sem arte própria); `from`/`to` recortam a imagem na largura.
 */
export type BookStop = {kind: 'front' | 'spread' | 'back'; pos: number | null; from: number; to: number};
export type BookPlan = {
  stops: BookStop[];
  /** Arte do dorso (recorte do meio da capa inteira) ou null quando o dorso é liso, na cor da capa. */
  spine: {pos: number; from: number; to: number} | null;
  /** Proporções (largura / altura) da lâmina aberta e de uma face da capa. */
  spreadRatio: number;
  faceRatio: number;
  /** Espessura do dorso em relação à altura do álbum (vista 4D). */
  spineRatio: number;
};

const ratioOf = (page?: ApprovalPage) => page && page.width > 0 && page.height > 0 ? page.width / page.height : 0;

export function bookPlan(pages: ApprovalPage[]): BookPlan {
  const coverPos = pages.findIndex(p => p.index === -1), backPos = pages.findIndex(p => p.index === -2);
  const spreads: BookStop[] = pages.flatMap((p, pos) => p.index >= 0 ? [{kind: 'spread' as const, pos, from: 0, to: 1}] : []);
  const coverRatio = ratioOf(pages[coverPos]) || 1;
  const spreadRatio = ratioOf(pages[spreads[0]?.pos ?? -1]) || coverRatio * 2;
  const sheets = spreads.length;
  if (coverPos < 0) return {stops: spreads, spine: null, spreadRatio, faceRatio: spreadRatio / 2, spineRatio: 0};
  // Capa inteira (verso + dorso + frente numa imagem só): vem marcada com o dorso; nas versões antigas,
  // reconhece pela largura (bem mais larga que uma página).
  const marked = pages[coverPos].spine || 0;
  const wrap = backPos < 0 && (marked > 0 || coverRatio > spreadRatio * .75);
  if (wrap) {
    const spine = marked || Math.max(0, Math.min(.2, 1 - spreadRatio / coverRatio));
    const face = (1 - spine) / 2;
    const faceRatio = face * coverRatio;
    return {
      stops: [{kind: 'front', pos: coverPos, from: 1 - face, to: 1}, ...spreads, {kind: 'back', pos: coverPos, from: 0, to: face}],
      spine: spine > 0 ? {pos: coverPos, from: face, to: face + spine} : null,
      spreadRatio, faceRatio,
      spineRatio: spine > 0 ? spine * coverRatio : plainSpine(faceRatio, sheets),
    };
  }
  return {
    stops: [{kind: 'front', pos: coverPos, from: 0, to: 1}, ...spreads, {kind: 'back', pos: backPos < 0 ? null : backPos, from: 0, to: 1}],
    spine: null, spreadRatio, faceRatio: coverRatio, spineRatio: plainSpine(coverRatio, sheets),
  };
}
/** Dorso liso: espessura estimada pelo número de lâminas (como no Diagramador). */
const plainSpine = (faceRatio: number, sheets: number) => Math.max(.035, Math.min(faceRatio * .12, .02 + sheets * .004));

/** Números das fotos que caem no recorte [from, to] da imagem, já nas coordenadas do recorte. */
export function cropBoxes(boxes: PhotoBox[], from: number, to: number): PhotoBox[] {
  if (from <= 0 && to >= 1) return boxes;
  const width = to - from;
  return boxes.flatMap(box => {
    const center = box.x + box.w / 2;
    if (center < from || center > to) return [];
    const x = Math.max(from, box.x), right = Math.min(to, box.x + box.w);
    return [{...box, x: (x - from) / width, w: (right - x) / width}];
  });
}
