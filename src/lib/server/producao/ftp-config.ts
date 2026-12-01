/**
 * Configuração da entrega dos JPGs de impressão ao FTP da produção (puro, sem rede, testável).
 *
 * Variáveis de ambiente:
 *  - PRODUCAO_FTP_HOST, PRODUCAO_FTP_USUARIO, PRODUCAO_FTP_SENHA (obrigatórias para ligar a entrega);
 *  - PRODUCAO_FTP_PORTA (padrão 21);
 *  - PRODUCAO_FTP_SEGURANCA: "explicita" (padrão, FTPS por AUTH TLS), "implicita" (FTPS na porta 990) ou "nenhuma";
 *  - PRODUCAO_FTP_PASTA: modelo da pasta, padrão "{os}/{item}/{album}" (doc da API: <OS>/<id_item>/<pasta>).
 *    Marcadores: {os}, {item} (id_item da produção), {codigo} (código SAX da lâmina), {pedido} (8 primeiros
 *    caracteres do pedido do site), {n} (número do item no pedido do site) e {album} (nome da pasta do álbum);
 *  - PRODUCAO_FTP_TIPO: tipo usado no POST /upload_ftp/<id_item>/<tipo> (padrão "P", lâmina pronta);
 *  - PRODUCAO_FTP_REGISTRAR: "nao" para não chamar o POST /upload_ftp depois de enviar;
 *  - PRODUCAO_APAGAR_TEMPORARIOS: "nao" para manter a cópia temporária depois da entrega conferida;
 *  - PRODUCAO_ENVIO_AUTOMATICO: "nao" para só enviar pelo botão do admin (padrão: envia ao confirmar o pagamento).
 */
export type FtpSecurity = 'explicita' | 'implicita' | 'nenhuma';
export type FtpConfig = {
  host: string; port: number; user: string; password: string; security: FtpSecurity;
  folderTemplate: string; tipo: string; register: boolean;
};

const no = (value: string | undefined) => ['nao', 'não', 'false', '0', 'off'].includes(String(value ?? '').trim().toLowerCase());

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
  const folderTemplate = (env.PRODUCAO_FTP_PASTA?.trim() || '{os}/{item}/{album}').replace(/^\/+|\/+$/g, '');
  if (!folderTemplate || folderTemplate.split('/').some(part => !part || part === '.' || part === '..')) return null;
  const tipo = (env.PRODUCAO_FTP_TIPO?.trim() || 'P').toUpperCase();
  if (!/^[A-Z0-9]{1,5}$/.test(tipo)) return null;
  return {host, port, user, password, security, folderTemplate, tipo, register: !no(env.PRODUCAO_FTP_REGISTRAR)};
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

export type FolderVars = {os: number; item?: number | null; codigo?: number | null; pedido: string; n: number; album: string};

/** Monta a pasta do álbum no FTP a partir do modelo. Marcador sem valor é erro (nunca grava no lugar errado). */
export function buildFtpFolder(template: string, vars: FolderVars): string {
  const values: Record<string, string> = {
    os: String(vars.os), pedido: ftpSegment(vars.pedido), n: String(vars.n), album: ftpSegment(vars.album),
    ...(vars.item ? {item: String(vars.item)} : {}), ...(vars.codigo ? {codigo: String(vars.codigo)} : {}),
  };
  const folder = template.replace(/\{([a-z]+)\}/g, (_, key: string) => {
    if (!values[key]) throw new Error(key === 'item'
      ? 'A produção não informou o id_item desta OS, que forma a pasta do FTP. Confirme com a Zangraf ou ajuste PRODUCAO_FTP_PASTA.'
      : `A pasta do FTP usa {${key}}, que não tem valor para este pedido.`);
    return values[key];
  });
  const parts = folder.split('/').map(part => part.trim());
  if (parts.some(part => !part || part === '.' || part === '..')) throw new Error('A pasta do FTP ficou inválida. Confira PRODUCAO_FTP_PASTA.');
  return '/' + parts.join('/');
}

/**
 * Nome do JPG no FTP, no padrão da produção: CAPA.jpg e LAMINA01.jpg, LAMINA02.jpg…
 * Só aceita os arquivos da regra (1 capa e 1 por lâmina aberta).
 */
export function ftpFileName(siteFilename: string): string {
  if (/^Capa\/capa-(inteira|frente)\.jpg$/.test(siteFilename)) return 'CAPA.jpg';
  const spread = /^Lâminas\/(\d{1,3})\.jpg$/.exec(siteFilename);
  if (spread && Number(spread[1]) > 0) return `LAMINA${String(Number(spread[1])).padStart(2, '0')}.jpg`;
  throw new Error(`O arquivo ${siteFilename} não segue a regra da produção (1 capa e 1 JPG por lâmina aberta).`);
}

/** Nome da pasta do álbum: "P<pedido>-<n>" (curto, sem acento, único dentro da OS). */
export function albumFolderName(orderId: string, itemNumber: number): string {
  return `P${orderId.slice(0, 8).toUpperCase()}-${itemNumber}`;
}
