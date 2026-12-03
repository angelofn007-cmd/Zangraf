/**
 * Aviso de produto personalizado, mostrado antes de finalizar o pedido.
 * Mudou qualquer palavra? Mude também a versão: ela fica gravada com cada aceite, junto com o texto.
 */
export const PERSONALIZED_NOTICE_VERSION = '2026-12-03';
export const PERSONALIZED_NOTICE_TITLE = 'ATENÇÃO: PRODUTOS PERSONALIZADOS';
export const PERSONALIZED_NOTICE_PARAGRAPHS = [
  'Nossos álbuns são produzidos sob encomenda, conforme as fotografias, características e especificações selecionadas pelo cliente.',
  'Antes de finalizar seu pedido, confira cuidadosamente as imagens, textos, diagramação, dimensões e acabamentos escolhidos.',
  'Problemas de fabricação, impressão, acabamento ou divergências em relação ao pedido serão analisados e solucionados conforme o Código de Defesa do Consumidor.',
  'As solicitações de cancelamento, devolução e arrependimento serão avaliadas de acordo com a legislação aplicável.',
];
export const PERSONALIZED_NOTICE_CHECKBOX = 'Li e estou ciente de que estou adquirindo um produto personalizado, produzido conforme as especificações do meu pedido.';
/** Texto completo guardado com o aceite. */
export const personalizedNoticeText = () => [PERSONALIZED_NOTICE_TITLE, ...PERSONALIZED_NOTICE_PARAGRAPHS, PERSONALIZED_NOTICE_CHECKBOX].join('\n\n');

/** Confere o aceite enviado pelo navegador. Devolve a mensagem de erro, ou null quando está tudo certo. */
export function personalizedNoticeError(value: unknown): string | null {
  const accept = value && typeof value === 'object' ? value as Record<string, unknown> : {};
  if (accept.accepted !== true) return 'Marque a caixa sobre produtos personalizados para finalizar o pedido.';
  if (accept.version !== PERSONALIZED_NOTICE_VERSION) return 'O aviso sobre produtos personalizados foi atualizado. Recarregue a página e leia de novo antes de finalizar.';
  return null;
}
