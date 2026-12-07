/** Canais de atendimento da Zangraf (cadastrados em Administração > Conteúdo do site). */
export type SupportContacts = {email: string; whatsapp: string; instagramUrl: string};

export const RECOVERY_MESSAGE = 'Olá! Preciso de ajuda para recuperar o acesso à minha conta Zangraf.';

export const hasSupport = (support: SupportContacts) => Boolean(support.email || support.whatsapp || support.instagramUrl);

/** 5544999998888 → +55 (44) 99999-8888. Números fora do padrão brasileiro aparecem como foram cadastrados, com "+". */
export function formatWhatsapp(digits: string) {
  const match = /^55(\d{2})(\d{4,5})(\d{4})$/.exec(digits);
  return match ? `+55 (${match[1]}) ${match[2]}-${match[3]}` : '+' + digits;
}

export const whatsappLink = (digits: string, text = RECOVERY_MESSAGE) => `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;

export const supportMailto = (email: string) => `mailto:${email}?subject=${encodeURIComponent('Recuperar acesso à minha conta')}&body=${encodeURIComponent(RECOVERY_MESSAGE + '\n\nE-mail da conta: ')}`;
