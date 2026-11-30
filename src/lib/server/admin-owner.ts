import 'server-only';
import {normalizeEmail, sameEmail} from '@/lib/admin-owner';

/**
 * Administrador principal (dono): a única conta que pode remover o acesso de outros
 * administradores. Definido pela variável de ambiente ZANGRAF_OWNER_EMAIL; o valor
 * abaixo é só o padrão do servidor e nunca é enviado ao navegador (a tela recebe `isOwner`).
 */
export const OWNER_EMAIL = normalizeEmail(process.env.ZANGRAF_OWNER_EMAIL || 'angelofn007@gmail.com');
export const isOwnerEmail = (email?: string | null) => sameEmail(email, OWNER_EMAIL);
