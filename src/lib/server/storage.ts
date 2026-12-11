import 'server-only';
import {r2Config} from '../r2.mjs';
export {deleteObjects, getObject, getObjectStart, presignUpload, putObject} from '../r2.mjs';

/** Há armazenamento de arquivos configurado (Cloudflare R2)? */
export const storageConfigured = () => r2Config() !== null;
