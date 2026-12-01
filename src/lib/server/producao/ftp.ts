import 'server-only';
import {Readable} from 'node:stream';
import {Client} from 'basic-ftp';
import type {FtpConfig} from './ftp-config';

/**
 * Conexão com o FTP da produção. Cada JPG sobe com um nome temporário (.parte) e só é renomeado
 * depois de conferido o tamanho: a produção nunca encontra um arquivo pela metade.
 * Nunca registra usuário nem senha.
 */
export interface FtpTransport {
  /** Envia o arquivo para <pasta>/<nome>, confere o tamanho no servidor e devolve os bytes gravados. */
  upload(folder: string, name: string, data: Buffer): Promise<number>;
  close(): void;
}

export class FtpDeliveryError extends Error { constructor(message: string) { super(message); this.name = 'FtpDeliveryError'; } }

const TIMEOUT_MS = 60_000;

function friendly(error: unknown): FtpDeliveryError {
  if (error instanceof FtpDeliveryError) return error;
  const code = (error as {code?: unknown})?.code;
  const message = (error as Error)?.message ?? '';
  if (code === 530 || /530|login/i.test(message)) return new FtpDeliveryError('O FTP da produção recusou o usuário ou a senha.');
  if (code === 'ENOTFOUND' || code === 'EAI_AGAIN') return new FtpDeliveryError('O endereço do FTP da produção não foi encontrado.');
  if (code === 'ECONNREFUSED' || code === 'ETIMEDOUT' || /timeout/i.test(message)) return new FtpDeliveryError('O FTP da produção não respondeu. Tente de novo em instantes.');
  if (/certificate|TLS|SSL/i.test(message)) return new FtpDeliveryError('Falha na conexão segura com o FTP da produção. Confira PRODUCAO_FTP_SEGURANCA.');
  if (code === 550 || /550/.test(message)) return new FtpDeliveryError('O FTP da produção não permitiu gravar nesta pasta.');
  return new FtpDeliveryError('Falha no envio pelo FTP da produção: ' + message.replace(/\s+/g, ' ').slice(0, 160));
}

export async function openFtp(config: FtpConfig): Promise<FtpTransport> {
  const client = new Client(TIMEOUT_MS);
  try {
    await client.access({
      host: config.host, port: config.port, user: config.user, password: config.password,
      secure: config.security === 'nenhuma' ? false : config.security === 'implicita' ? 'implicit' : true,
      secureOptions: {servername: config.host},
    });
  } catch (error) { client.close(); throw friendly(error); }
  return {
    async upload(folder, name, data) {
      try {
        await client.ensureDir(folder);
        const temporary = name + '.parte';
        await client.uploadFrom(Readable.from(data), temporary);
        const size = await client.size(temporary);
        if (size !== data.length) throw new FtpDeliveryError(`O FTP gravou ${size} de ${data.length} bytes de ${name}. O envio será repetido.`);
        await client.remove(name, true);
        await client.rename(temporary, name);
        const final = await client.size(name);
        if (final !== data.length) throw new FtpDeliveryError(`${name} ficou com tamanho diferente no FTP. O envio será repetido.`);
        return final;
      } catch (error) { throw friendly(error); }
    },
    close() { client.close(); },
  };
}
