/**
 * Situações do pedido na produção, como na documentação da API da Zangraf ("Status Possíveis", webhook).
 * Puro (sem banco): usado no servidor, na área do cliente e no painel. Testado em tests/production-status.cjs.
 */
export const PRODUCTION_STATUSES = ['RECEBIDO', 'OS_GERADA', 'OP_GERADA', 'FATURADO', 'ENVIADO', 'CANCELADO'] as const;
export type ProductionStatus = typeof PRODUCTION_STATUSES[number];

/** Texto que a produção envia no campo "situacao" do webhook. */
export const PRODUCTION_SITUACAO: Record<ProductionStatus, string> = {
  RECEBIDO: 'Pedido Recebido',
  OS_GERADA: 'Ordem de Producao Criada',
  OP_GERADA: 'Em Producao',
  FATURADO: 'Faturado',
  ENVIADO: 'Enviado',
  CANCELADO: 'Cancelado',
};

/** Como mostramos ao cliente e à equipe. */
export const PRODUCTION_LABELS: Record<ProductionStatus, string> = {
  RECEBIDO: 'Pedido recebido pela produção',
  OS_GERADA: 'Ordem de serviço gerada',
  OP_GERADA: 'Em produção',
  FATURADO: 'Faturado',
  ENVIADO: 'Enviado',
  CANCELADO: 'Cancelado na produção',
};

export const PRODUCTION_DESCRIPTIONS: Record<ProductionStatus, string> = {
  RECEBIDO: 'Pedido foi recebido e registrado no sistema da produção.',
  OS_GERADA: 'A ordem de serviço foi gerada.',
  OP_GERADA: 'A ordem de produção foi criada e a impressão começou.',
  FATURADO: 'O pedido foi faturado.',
  ENVIADO: 'O pedido foi enviado.',
  CANCELADO: 'O pedido foi cancelado na produção.',
};

/** Ordem das etapas (CANCELADO fica fora da sequência). */
const RANK: Record<ProductionStatus, number> = {RECEBIDO: 1, OS_GERADA: 2, OP_GERADA: 3, FATURADO: 4, ENVIADO: 5, CANCELADO: 99};
export const PRODUCTION_STEPS = PRODUCTION_STATUSES.filter(s => s !== 'CANCELADO');

export function isProductionStatus(value: unknown): value is ProductionStatus {
  return typeof value === 'string' && (PRODUCTION_STATUSES as readonly string[]).includes(value);
}

const plain = (value: string) => value.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const BY_TEXT = new Map<string, ProductionStatus>(PRODUCTION_STATUSES.flatMap(code => [
  [plain(code), code], [plain(PRODUCTION_SITUACAO[code]), code], [plain(PRODUCTION_LABELS[code]), code],
]));

/**
 * "situacao" do webhook (ou o código interno) → código. Aceita acentos e maiúsculas:
 * "Em Produção", "EM PRODUCAO" e "OP_GERADA" dão OP_GERADA. Texto desconhecido → null.
 */
export function productionStatusFrom(value: unknown): ProductionStatus | null {
  if (typeof value !== 'string' || !value.trim()) return null;
  return BY_TEXT.get(plain(value)) ?? null;
}

/**
 * Atualizações automáticas (webhook, consulta da OS) só avançam: um aviso atrasado não faz o pedido voltar.
 * Cancelamento sempre vale. Quem corrige para trás é a equipe, pelo painel.
 */
export function shouldAdvance(current: unknown, next: ProductionStatus): boolean {
  if (!isProductionStatus(current)) return true;
  if (current === next) return false;
  if (next === 'CANCELADO') return true;
  if (current === 'CANCELADO') return false;
  return RANK[next] > RANK[current];
}

/** Situação a partir do GET /os/<codigo>: com OP em algum produto já está em produção. */
export function statusFromOs(os: {produtos?: {op?: unknown}[] | null}): ProductionStatus {
  return (os.produtos ?? []).some(p => p.op !== null && p.op !== undefined && String(p.op).trim() !== '') ? 'OP_GERADA' : 'OS_GERADA';
}

/** Código de rastreio dos Correios (AA123456789BR). Outros formatos são guardados como vieram. */
export function trackingCode(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const text = value.trim().toUpperCase().replace(/\s+/g, '');
  return text ? text.slice(0, 80) : null;
}
export const isCorreiosCode = (code: string) => /^[A-Z]{2}\d{9}[A-Z]{2}$/.test(code);
