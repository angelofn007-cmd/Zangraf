/**
 * Configuração da integração com a produção (puro, sem rede, testável).
 *
 * Dois modos de autenticação, escolhidos pelas variáveis de ambiente:
 *  - PRODUCAO_API_TOKEN: token de acesso (começa com zgf_, não expira, ligado a UM cliente do SAX);
 *  - PRODUCAO_API_EMAIL + PRODUCAO_API_SENHA: login de um usuário da produção; o POST /token
 *    devolve um JWT de 30 minutos (pode agir por qualquer cliente).
 * Sem PRODUCAO_API_URL, ou sem nenhum dos dois modos, a integração fica desligada.
 */
export type ProducaoAuth = {mode: 'token'; token: string} | {mode: 'login'; email: string; senha: string};
export type ProducaoConfig = {baseUrl: string; auth: ProducaoAuth; secure: boolean; email: string | null};

export function parseProducaoConfig(env: Record<string, string | undefined>): ProducaoConfig | null {
  const raw = env.PRODUCAO_API_URL?.trim();
  if (!raw) return null;
  let url: URL;
  try { url = new URL(raw); } catch { return null; }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
  const baseUrl = url.origin + url.pathname.replace(/\/+$/, '');
  const token = env.PRODUCAO_API_TOKEN?.trim();
  const email = env.PRODUCAO_API_EMAIL?.trim() || null;
  const senha = env.PRODUCAO_API_SENHA;
  let auth: ProducaoAuth;
  if (token) auth = {mode: 'token', token};
  else if (email && senha) auth = {mode: 'login', email, senha};
  else return null;
  return {baseUrl, auth, secure: url.protocol === 'https:', email};
}

/** Descrição segura da configuração, para a tela da administração (nunca inclui token nem senha). */
export function describeConfig(config: ProducaoConfig | null) {
  if (!config) return {configured: false as const};
  const host = new URL(config.baseUrl).host;
  return {
    configured: true as const, host, secure: config.secure,
    mode: config.auth.mode,
    modeLabel: config.auth.mode === 'token' ? 'Token de acesso (zgf_)' : 'Login da produção (JWT de 30 min)',
    tokenLooksValid: config.auth.mode === 'token' ? config.auth.token.startsWith('zgf_') : true,
  };
}

/** Mensagem em português para um erro da API ({"erro": "..."}), com fallback por status. */
export function producaoErrorMessage(status: number, body: unknown): string {
  const erro = body && typeof body === 'object' ? ((body as Record<string, unknown>).erro ?? (body as Record<string, unknown>).message) : undefined;
  if (typeof erro === 'string' && erro.trim()) return erro.trim().slice(0, 300);
  switch (status) {
    case 400: return 'A produção recusou os dados enviados. Confira os campos.';
    case 401: return 'A produção não aceitou a credencial. Confira o token ou o login da integração.';
    case 403: return 'A credencial da integração não tem permissão para esta ação.';
    case 404: return 'Não encontrado na produção.';
    case 409: return 'A produção ainda está processando uma requisição igual. Tente de novo em instantes.';
    case 410: return 'O link expirou na produção.';
    case 422: return 'A produção não pôde processar: produto inativo ou sem preço na tabela do cliente.';
    default: return status >= 500 ? 'A produção teve um erro interno. Tente novamente em instantes.' : `A produção respondeu com o código ${status}.`;
  }
}
