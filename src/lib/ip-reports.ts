export const REPORT_STATUSES = {recebida: 'Recebida', em_analise: 'Em análise', aguardando: 'Aguardando informações', resolvida: 'Resolvida', rejeitada: 'Rejeitada'} as const;
export type ReportStatus = keyof typeof REPORT_STATUSES;
export const RELATIONS = {titular: 'Sou o titular dos direitos', representante: 'Represento o titular'} as const;
export const MAX_FILES = 3;
export const MAX_FILE_BYTES = 5 * 1024 * 1024;
export type ReportInput = {name: string; email: string; relation: keyof typeof RELATIONS; work: string; location: string; details: string};

/** Confere o formulário; lança uma mensagem simples quando algo falta. */
export function parseReport(get: (key: string) => unknown): ReportInput {
  const text = (key: string, min: number, max: number, message: string) => {
    const raw = get(key); const value = typeof raw === 'string' ? raw.trim() : '';
    if (value.length < min || value.length > max) throw new Error(message);
    return value;
  };
  const name = text('name', 3, 120, 'Informe seu nome.');
  const email = text('email', 5, 254, 'Informe um e-mail válido.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Informe um e-mail válido.');
  const relation = get('relation');
  if (relation !== 'titular' && relation !== 'representante') throw new Error('Diga se você é o titular ou o representante.');
  const work = text('work', 5, 2000, 'Descreva a obra ou marca protegida.');
  const location = text('location', 5, 2000, 'Diga onde está o conteúdo denunciado.');
  const details = text('details', 10, 5000, 'Explique o motivo da denúncia.');
  if (get('truth') !== 'on') throw new Error('Confirme que as informações são verdadeiras.');
  return {name, email, relation, work, location, details};
}
/** Tipo real do arquivo pelos primeiros bytes (a extensão não vale como prova). */
export function evidenceType(bytes: Uint8Array): 'image/jpeg' | 'image/png' | 'application/pdf' | null {
  const starts = (...values: number[]) => values.every((value, index) => bytes[index] === value);
  if (starts(0xff, 0xd8, 0xff)) return 'image/jpeg';
  if (starts(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return 'image/png';
  if (starts(0x25, 0x50, 0x44, 0x46, 0x2d)) return 'application/pdf';
  return null;
}
export const isReportStatus = (value: unknown): value is ReportStatus => typeof value === 'string' && Object.hasOwn(REPORT_STATUSES, value);
