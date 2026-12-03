/**
 * Limites dos arquivos enviados pelos clientes, num só lugar (navegador e servidor).
 * Medido com fotos reais: uma lâmina grande fica entre 3 e 12 MB; com muito detalhe pode passar de 12 MB.
 */
const MB = 1024 * 1024;
const GB = 1024 * MB;

/** Tamanho máximo de um JPG de impressão. */
export const MAX_FILE_MB = 40;
export const MAX_FILE_BYTES = MAX_FILE_MB * MB;
/** Maior álbum: 60 lâminas + capa frente e verso. */
export const MAX_FILES_PER_ALBUM = 62;
export const MAX_ALBUMS_PER_ORDER = 10;
export const MAX_FILES_PER_ORDER = MAX_FILES_PER_ALBUM * MAX_ALBUMS_PER_ORDER;
/** Pedidos novos por cliente em uma hora (evita abuso). */
export const MAX_ORDERS_PER_HOUR = 20;
/** Espaço por cliente: 10 álbuns no tamanho máximo, com todos os JPGs no limite, e mais uma folga. */
export const USER_BUDGET_BYTES = 30 * GB;
/** Teto de segurança somando todos os clientes (gasto do R2). ARQUIVOS_LIMITE_GB no .env muda o valor. */
export const DEFAULT_STORE_BUDGET_GB = 2000;
/** Validade do link de envio: dá tempo de enviar 40 MB numa internet lenta. */
export const UPLOAD_LINK_SECONDS = 30 * 60;

export function storeBudgetBytes(env: Record<string, string | undefined>): number {
  const value = Number(env.ARQUIVOS_LIMITE_GB?.trim() || NaN);
  return (Number.isFinite(value) && value > 0 ? value : DEFAULT_STORE_BUDGET_GB) * GB;
}
