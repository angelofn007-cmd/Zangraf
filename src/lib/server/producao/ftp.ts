/**
 * TODO(produção/FTP): envio das fotos originais para a diagramação — FORA DO ESCOPO por enquanto.
 *
 * Pela documentação da API, as fotos de cada álbum vão por FTP para
 *   /<OS>/<id_item>/<pasta>/<sha256>.jpg
 * e depois são registradas com POST /upload_ftp/<id_item>/D (tipo D = diagramação).
 * Só então o POST /diagramacao/<id_item> encontra as fotos (enquanto faltar alguma, a
 * situação fica AGUARDANDO_FOTOS com `fotos_faltando`).
 *
 * Esta interface marca o ponto de encaixe; ainda não há implementação nem credenciais de FTP.
 * Perguntas em aberto para a produção: endereço/usuário do FTP, se aceita FTPS/SFTP, e o corpo do
 * POST /upload_ftp/<id_item>/D (não documentado).
 */
export type FotoParaEnvio = {sha256: string; bytes: Uint8Array | Blob};

export interface DiagramacaoFotoUploader {
  /** Envia as fotos que faltam para /<os>/<idItem>/<pasta>/ e registra o upload (tipo D). */
  enviarFotos(input: {os: number; idItem: number; pasta: string; fotos: FotoParaEnvio[]}): Promise<{enviadas: number}>;
}

export const fotoUploaderNaoConfigurado: DiagramacaoFotoUploader = {
  async enviarFotos() {
    throw new Error('Envio de fotos por FTP para a produção ainda não foi implementado.');
  },
};
