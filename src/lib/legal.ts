/** Mudou o texto? Mude a versão: termos novos pedem um novo aceite. */
export const TERMS_VERSION = '2026-12-03';
export const MARKETING_VERSION = '2026-12-03';
export const AI_VERSION = '2026-12-03';
export const CONTACT_EMAIL = 'atendimentos.zangrafweb@gmail.com';
export const MARKETING_LABEL = 'Quero receber novidades e ofertas da Zangraf por e-mail. (opcional)';
export const AI_LABEL = 'Autorizo o uso de informações sobre minhas dificuldades no site para treinar ou melhorar ferramentas de IA da Zangraf. (opcional)';
export type ConsentKind = 'terms' | 'marketing' | 'ai';
export const CONSENT_VERSIONS: Record<ConsentKind, string> = {terms: TERMS_VERSION, marketing: MARKETING_VERSION, ai: AI_VERSION};
