/**
 * E-mail que avisa o fotógrafo da decisão do cliente: álbum aprovado ou ajustes pedidos.
 * Função pura (sem banco nem rede): o servidor passa os endereços das imagens e do Diagramador.
 * HTML de e-mail: tabelas e estilos em linha, para abrir igual no Gmail, Outlook e celular.
 */
import type {RequestGroup} from './approval';

export type DecisionEmailInput = {
  kind: 'approved' | 'changes';
  albumName: string;
  /** Nome que o cliente escreveu. */
  decidedBy: string;
  decidedAt: Date;
  totalPages: number;
  groups: RequestGroup[];
  /** Endereço da prévia de uma lâmina; com fotos, elas aparecem destacadas e numeradas. */
  pageImage: (position: number, photos?: number[]) => string;
  editorUrl: string;
  logoUrl: string;
};

const INK = '#252720', MUTED = '#6d6e64', LINE = '#dcdccd', PAPER = '#fffdf7', BEIGE = '#f5f0e6', YELLOW = '#fdf153', OLIVE = '#777b65', PINK = '#e81aa5';
const SERIF = "Georgia,'Times New Roman',serif", SANS = 'Arial,Helvetica,sans-serif';

const escapeHtml = (value: string) => value.replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'})[c]!);
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const when = (date: Date) => {
  const day = new Intl.DateTimeFormat('pt-BR', {day: '2-digit', month: '2-digit', timeZone: 'America/Sao_Paulo'}).format(date);
  const hour = new Intl.DateTimeFormat('pt-BR', {hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo'}).format(date);
  return `${day} às ${hour}`;
};

function button(href: string, label: string) {
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center" style="margin:0 auto"><tr>
<td bgcolor="${YELLOW}" style="background:${YELLOW}">
<a href="${escapeHtml(href)}" style="display:inline-block;padding:17px 30px;font:500 14px ${SANS};color:${INK};text-decoration:none;letter-spacing:.01em">${escapeHtml(label)}&nbsp;&nbsp;&rarr;</a>
</td></tr></table>`;
}

function image(src: string, alt: string) {
  return `<img src="${escapeHtml(src)}" alt="${escapeHtml(alt)}" width="520" style="display:block;width:100%;max-width:520px;height:auto;border:0;border-radius:3px;background:#ebe7dc">`;
}

function badge(photo: number | null) {
  return photo
    ? `<span style="display:inline-block;min-width:22px;height:22px;padding:0 6px;border-radius:11px;background:${PINK};color:#fff;font:700 12px/22px ${SANS};text-align:center;box-sizing:border-box">${photo}</span>`
    : `<span style="display:inline-block;height:22px;padding:0 9px;border-radius:11px;background:#efecdc;color:${INK};font:700 11px/22px ${SANS}">Lâmina toda</span>`;
}

function group(input: DecisionEmailInput, g: RequestGroup) {
  const photos = [...new Set(g.items.map(i => i.photo).filter((n): n is number => !!n))];
  const rows = g.items.map(item => `<tr><td style="padding:12px 0 0;vertical-align:top;width:1%;white-space:nowrap">${badge(item.photo)}</td>
<td style="padding:13px 0 0 12px;vertical-align:top">
<div style="font:700 14px/1.35 ${SANS};color:${INK}">${escapeHtml(item.action === 'Outro' ? 'Pedido' : item.action)}</div>
${item.detail ? `<div style="margin-top:4px;padding:8px 12px;border-left:3px solid ${YELLOW};background:${BEIGE};font:14px/1.5 ${SANS};color:${INK};white-space:pre-wrap">${escapeHtml(item.detail)}</div>` : ''}
</td></tr>`).join('');
  return `<tr><td style="padding:30px 0 0">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
<tr><td style="padding:0 0 10px;font:400 20px/1.2 ${SERIF};letter-spacing:-.02em;color:${INK}">${escapeHtml(g.label)}
<span style="font:12px ${SANS};color:${MUTED};letter-spacing:0">&nbsp;·&nbsp;${plural(g.items.length, 'ajuste', 'ajustes')}</span></td></tr>
<tr><td>${image(input.pageImage(g.position, photos), g.label)}</td></tr>
<tr><td><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${rows}</table></td></tr>
</table></td></tr>`;
}

export function decisionEmail(input: DecisionEmailInput) {
  const changes = input.groups.reduce((sum, g) => sum + g.items.length, 0);
  const approved = input.kind === 'approved';
  const who = input.decidedBy.trim() || 'O cliente';
  const subject = approved ? `✓ ${who} aprovou o álbum "${input.albumName}"` : `${who} pediu ${plural(changes, 'ajuste', 'ajustes')} no álbum "${input.albumName}"`;
  const tag = approved ? ['#4f8a4b', 'APROVADO'] : ['#e08a12', 'AJUSTES PEDIDOS'];
  const title = approved ? `Álbum <em style="font-style:italic;color:${OLIVE}">aprovado</em>` : `<em style="font-style:italic;color:${OLIVE}">${plural(changes, 'ajuste', 'ajustes')}</em> ${changes === 1 ? 'pedido' : 'pedidos'}`;
  const lead = approved
    ? `<strong>${escapeHtml(who)}</strong> aprovou <strong>${escapeHtml(input.albumName)}</strong> em ${when(input.decidedAt)}, depois de ver as ${input.totalPages} lâminas.`
    : `<strong>${escapeHtml(who)}</strong> revisou <strong>${escapeHtml(input.albumName)}</strong> e pediu mudanças em ${plural(input.groups.length, 'lâmina', 'lâminas')}. As fotos estão numeradas e destacadas.`;
  const body = approved
    ? `<tr><td style="padding:28px 0 0">${image(input.pageImage(0), 'Capa do álbum')}</td></tr>`
    : input.groups.map(g => group(input, g)).join('');

  const html = `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${escapeHtml(subject)}</title></head>
<body style="margin:0;padding:0;background:${BEIGE}">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${escapeHtml(approved ? `Aprovado em ${when(input.decidedAt)}.` : `${plural(changes, 'ajuste', 'ajustes')} em ${plural(input.groups.length, 'lâmina', 'lâminas')}.`)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${BEIGE}" style="background:${BEIGE}"><tr><td align="center" style="padding:32px 14px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px">
<tr><td align="center" style="padding:0 0 22px"><img src="${escapeHtml(input.logoUrl)}" alt="Zangraf" width="118" style="display:block;width:118px;height:auto;border:0"></td></tr>
<tr><td bgcolor="${PAPER}" style="background:${PAPER};border:1px solid ${LINE};border-radius:8px;padding:36px 40px 40px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
<tr><td style="font:600 10px ${SANS};letter-spacing:.18em;color:${tag[0]}"><span style="display:inline-block;width:8px;height:8px;border-radius:4px;background:${tag[0]};vertical-align:1px"></span>&nbsp;&nbsp;${tag[1]}</td></tr>
<tr><td style="padding:12px 0 0;font:400 38px/1.08 ${SERIF};letter-spacing:-.05em;color:${INK}">${title}</td></tr>
<tr><td style="padding:14px 0 0;font:15px/1.6 ${SANS};color:${MUTED}">${lead}</td></tr>
${body}
<tr><td style="padding:34px 0 0">${button(input.editorUrl, approved ? 'Abrir no Diagramador' : 'Corrigir no Diagramador')}</td></tr>
</table></td></tr>
<tr><td align="center" style="padding:20px 24px 0;font:12px/1.6 ${SANS};color:${MUTED}">Você recebe este aviso porque enviou este álbum para aprovação pela Zangraf.</td></tr>
</table></td></tr></table></body></html>`;

  const text = approved
    ? `${who} aprovou o álbum "${input.albumName}" em ${when(input.decidedAt)}.\n\nAbrir no Diagramador: ${input.editorUrl}`
    : `${who} pediu ${plural(changes, 'ajuste', 'ajustes')} no álbum "${input.albumName}":\n\n` +
      input.groups.map(g => `${g.label}\n` + g.items.map(i => `  • ${i.photo ? `Foto ${i.photo}` : 'Lâmina toda'}: ${i.action === 'Outro' ? i.detail : i.action + (i.detail ? ` (${i.detail})` : '')}`).join('\n')).join('\n\n') +
      `\n\nCorrigir no Diagramador: ${input.editorUrl}`;
  return {subject, html, text};
}
