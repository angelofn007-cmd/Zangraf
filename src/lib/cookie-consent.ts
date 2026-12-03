/** Controle central de consentimento. Nenhum rastreador pode ser carregado fora de `runWithConsent`. */
export const CONSENT_KEY = 'zangraf-consent-v1';
export const CONSENT_VERSION = '2026-12-03';
export const CONSENT_EVENT = 'zangraf-consent-change';
export const OPTIONAL_CATEGORIES = ['analytics', 'marketing', 'personalization'] as const;
export type Category = typeof OPTIONAL_CATEGORIES[number];
export type Consent = Record<Category, boolean> & {version: string; at: string};

/** Lê um registro guardado; qualquer coisa inválida ou de outra versão vale como "sem escolha". */
export function parseConsent(raw: string | null): Consent | null {
  try {
    const value = JSON.parse(raw ?? 'null');
    if (!value || value.version !== CONSENT_VERSION || typeof value.at !== 'string' || OPTIONAL_CATEGORIES.some(key => typeof value[key] !== 'boolean')) return null;
    return value;
  } catch { return null; }
}
export function readConsent(): Consent | null { try { return parseConsent(localStorage.getItem(CONSENT_KEY)); } catch { return null; } }
export function allowed(category: Category) { return readConsent()?.[category] === true; }
/** Guarda a escolha. Devolve true se alguma permissão foi retirada (a página precisa recarregar para parar o que já rodava). */
export function saveConsent(choice: Record<Category, boolean>): boolean {
  const before = readConsent();
  const next = {analytics: choice.analytics === true, marketing: choice.marketing === true, personalization: choice.personalization === true};
  localStorage.setItem(CONSENT_KEY, JSON.stringify({...next, version: CONSENT_VERSION, at: new Date().toISOString()}));
  window.dispatchEvent(new Event(CONSENT_EVENT));
  return OPTIONAL_CATEGORIES.some(key => before?.[key] && !next[key]);
}
/** Executa `start` uma única vez, só quando (e se) a categoria for autorizada. Devolve a função que cancela a espera. */
export function runWithConsent(category: Category, start: () => void): () => void {
  let done = false;
  const check = () => { if (!done && allowed(category)) { done = true; window.removeEventListener(CONSENT_EVENT, check); start(); } };
  window.addEventListener(CONSENT_EVENT, check);
  check();
  return () => { done = true; window.removeEventListener(CONSENT_EVENT, check); };
}
