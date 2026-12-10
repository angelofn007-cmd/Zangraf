/**
 * Configuração da entrega dos JPGs de impressão ao FTP da produção (puro, sem rede, testável).
 *
 * Variáveis de ambiente:
 *  - PRODUCAO_FTP_HOST, PRODUCAO_FTP_USUARIO, PRODUCAO_FTP_SENHA (obrigatórias para ligar a entrega);
 *  - PRODUCAO_FTP_PORTA (padrão 21);
 *  - PRODUCAO_FTP_SEGURANCA: "explicita" (padrão, FTPS por AUTH TLS), "implicita" (FTPS na porta 990) ou "nenhuma";
 *  - PRODUCAO_FTP_PASTA: pasta do pedido, padrão "{os}". Marcadores: {os} e {pedido} (8 primeiros caracteres
 *    do pedido do site). Dentro dela vai a estrutura combinada com a XKey em 10/12/2026 (ver productionPath):
 *      <pedido>/<tamanho>/CAPA/001.jpg, 002.jpg…           (só os JPGs, com o número do miolo)
 *      <pedido>/<tamanho>/MIOLO/001/001.jpg, 002.jpg…      (uma pasta por miolo, com as lâminas)
 *    Um tamanho só = uma pasta; tamanhos diferentes = uma pasta por tamanho ("24x34", "30x22"…);
 *  - PRODUCAO_FTP_REGISTRAR: "sim" para também chamar o POST /upload_ftp/<id_item>/<tipo> depois de enviar
 *    (desligado: nessa estrutura a produção pega os arquivos na pasta);
 *  - PRODUCAO_FTP_TIPO: tipo usado no POST /upload_ftp (padrão "P", lâmina pronta);
 *  - PRODUCAO_APAGAR_TEMPORARIOS: "nao" para manter a cópia temporária depois da entrega conferida;
 *  - PRODUCAO_ENVIO_AUTOMATICO: "nao" para só enviar pelo botão do admin (padrão: envia ao confirmar o pagamento).
 */
export type FtpSecurity = 'explicita' | 'implicita' | 'nenhuma';
export type FtpConfig = {
  host: string; port: number; user: string; password: string; security: FtpSecurity;
  folderTemplate: string; tipo: string; register: boolean;
};

const no = (value: string | undefined) => ['nao', 'não', 'false', '0', 'off'].includes(String(value ?? '').trim().toLowerCase());
const yes = (value: string | undefined) => ['sim', 'true', '1', 'on'].includes(String(value ?? '').trim().toLowerCase());

export function parseFtpConfig(env: Record<string, string | undefined>): FtpConfig | null {
  const host = env.PRODUCAO_FTP_HOST?.trim();
  const user = env.PRODUCAO_FTP_USUARIO?.trim();
  const password = env.PRODUCAO_FTP_SENHA;
  if (!host || !user || !password) return null;
  if (!/^[a-zA-Z0-9.-]{1,253}$/.test(host)) return null;
  const port = env.PRODUCAO_FTP_PORTA?.trim() ? Number(env.PRODUCAO_FTP_PORTA) : 21;
  if (!Number.isInteger(port) || port < 1 || port > 65535) return null;
  const rawSecurity = (env.PRODUCAO_FTP_SEGURANCA ?? 'explicita').trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const security: FtpSecurity | null = rawSecurity === 'explicita' || rawSecurity === 'implicita' || rawSecurity === 'nenhuma' ? rawSecurity : null;
  if (!security) return null;
  const folderTemplate = (env.PRODUCAO_FTP_PASTA?.trim() || '{os}').replace(/^\/+|\/+$/g, '');
  if (!folderTemplate || folderTemplate.split('/').some(part => !part || part === '.' || part === '..')) return null;
  const tipo = (env.PRODUCAO_FTP_TIPO?.trim() || 'P').toUpperCase();
  if (!/^[A-Z0-9]{1,5}$/.test(tipo)) return null;
  return {host, port, user, password, security, folderTemplate, tipo, register: yes(env.PRODUCAO_FTP_REGISTRAR)};
}

export const autoDeliveryEnabled = (env: Record<string, string | undefined>) => !no(env.PRODUCAO_ENVIO_AUTOMATICO);
export const deleteTemporaryEnabled = (env: Record<string, string | undefined>) => !no(env.PRODUCAO_APAGAR_TEMPORARIOS);

/** Descrição segura para o admin (sem usuário nem senha). */
export function describeFtpConfig(config: FtpConfig | null) {
  if (!config) return {configured: false as const};
  return {configured: true as const, host: config.host, port: config.port, security: config.security, folder: config.folderTemplate, tipo: config.tipo, register: config.register};
}

/** Um pedaço de caminho seguro para FTP: sem acentos, barras nem caracteres de controle. */
export function ftpSegment(value: unknown): string {
  const text = String(value ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-zA-Z0-9 ._-]+/g, '-').replace(/\s+/g, ' ').replace(/-+/g, '-').trim().replace(/^[.-]+|[.-]+$/g, '');
  return text.slice(0, 80);
}

export type FolderVars = {os: number; pedido: string};

/** Monta a pasta do pedido no FTP a partir do modelo. Marcador sem valor é erro (nunca grava no lugar errado). */
export function buildFtpFolder(template: string, vars: FolderVars): string {
  const values: Record<string, string> = {os: String(vars.os), pedido: ftpSegment(vars.pedido)};
  const folder = template.replace(/\{([a-z]+)\}/g, (_, key: string) => {
    if (!values[key]) throw new Error(`A pasta do FTP usa {${key}}, que não existe. Use {os} ou {pedido} em PRODUCAO_FTP_PASTA.`);
    return values[key];
  });
  const parts = folder.split('/').map(part => part.trim());
  if (parts.some(part => !part || part === '.' || part === '..')) throw new Error('A pasta do FTP ficou inválida. Confira PRODUCAO_FTP_PASTA.');
  return '/' + parts.join('/');
}

/** Pasta do tamanho: "24 × 34 cm" → "24x34". */
export function sizeFolderName(label: unknown): string {
  const match = /^\s*(\d+(?:[.,]\d+)?)\s*[x×X]\s*(\d+(?:[.,]\d+)?)\s*(?:cm)?\s*$/.exec(String(label ?? ''));
  if (!match) throw new Error(`O tamanho "${String(label ?? '')}" não está no formato largura × altura. Confira o produto do pedido.`);
  return `${match[1].replace(',', '.')}x${match[2].replace(',', '.')}`;
}

const three = (n: number) => String(n).padStart(3, '0');

/**
 * Onde cada JPG do site vai dentro da pasta do pedido, na estrutura da XKey:
 *  - capa do miolo N → <tamanho>/CAPA/<NNN>.jpg (a capa leva o número do miolo; na CAPA não há subpastas);
 *  - lâmina L do miolo N → <tamanho>/MIOLO/<NNN>/<LLL>.jpg.
 * Só aceita os arquivos da regra (1 capa e 1 JPG por lâmina aberta).
 */
export function productionPath(siteFilename: string, size: string, miolo: number): {folder: string; name: string} {
  if (!Number.isInteger(miolo) || miolo < 1 || miolo > 999) throw new Error('Número do miolo fora de 1 a 999.');
  if (/^Capa\/capa-(inteira|frente)\.jpg$/.test(siteFilename)) return {folder: `${size}/CAPA`, name: `${three(miolo)}.jpg`};
  const spread = /^Lâminas\/(\d{1,3})\.jpg$/.exec(siteFilename);
  if (spread && Number(spread[1]) > 0) return {folder: `${size}/MIOLO/${three(miolo)}`, name: `${three(Number(spread[1]))}.jpg`};
  throw new Error(`O arquivo ${siteFilename} não segue a regra da produção (1 capa e 1 JPG por lâmina aberta).`);
}

/**
 * Números dos miolos de cada item, contados dentro de cada tamanho na ordem do pedido. Um item com quantidade N
 * ocupa N números seguidos (a OS pede as lâminas e a capa de cada cópia).
 */
export function mioloNumbers(items: {size: string; copies: number}[]): number[][] {
  const perSize = new Map<string, number>();
  return items.map(({size, copies}) => {
    const count = Number.isInteger(copies) && copies > 0 ? copies : 1;
    const first = (perSize.get(size) ?? 0) + 1;
    perSize.set(size, first + count - 1);
    return Array.from({length: count}, (_, i) => first + i);
  });
}
