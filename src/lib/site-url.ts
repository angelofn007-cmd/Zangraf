/** Endereço público do site, sem barra no fim (BETTER_AUTH_URL). */
export function siteUrl(env: Record<string, string | undefined> = process.env): string | null {
  try { return new URL(env.BETTER_AUTH_URL ?? '').origin; } catch { return null; }
}

/** Só o endereço definitivo aparece no Google; o provisório e o local ficam de fora. */
export function isPublicSite(env: Record<string, string | undefined> = process.env): boolean {
  return ['https://www.zangraf.com.br', 'https://zangraf.com.br'].includes(siteUrl(env) ?? '');
}
