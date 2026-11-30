/**
 * Comparação de e-mails do administrador principal (pura, sem nenhum e-mail embutido).
 * O e-mail do dono fica só no servidor: src/lib/server/admin-owner.ts.
 */
export const normalizeEmail = (email?: string | null) => (email ?? '').trim().toLowerCase();
export const sameEmail = (email: string | null | undefined, owner: string | null | undefined) => {
  const a = normalizeEmail(email), b = normalizeEmail(owner);
  return !!a && !!b && a === b;
};
