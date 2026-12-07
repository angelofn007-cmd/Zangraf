import 'server-only';
import {defaultSiteContent, parseSiteContent, parseAdminSiteContent, type SiteContent, type AdminSiteContent} from '@/lib/site-content';
import {databaseConfigured, getDatabase} from './db';
import type {SupportContacts} from '@/lib/support';

async function readStoredContent() {
  if (!databaseConfigured()) return {};
  const result = await getDatabase().query("SELECT data FROM zangraf_settings WHERE `key`='site'");
  return result.rows[0]?.data ?? {};
}
export async function getSiteContent(): Promise<SiteContent> {
  return parseSiteContent({...defaultSiteContent, ...await readStoredContent()});
}
/** Canais de atendimento para recuperar a conta. Sem e-mail cadastrado no conteúdo, usa o EMAIL_REPLY_TO. Nunca falha. */
export async function getSupportContacts(): Promise<SupportContacts> {
  const content = await getSiteContent().catch(() => null);
  const replyTo = process.env.EMAIL_REPLY_TO?.trim().match(/<([^>]+)>/)?.[1] ?? process.env.EMAIL_REPLY_TO?.trim() ?? '';
  return {email: content?.contactEmail || replyTo, whatsapp: content?.whatsapp ?? '', instagramUrl: content?.instagramUrl ?? ''};
}
export async function getAdminSiteContent(): Promise<AdminSiteContent> {
  return parseAdminSiteContent({...defaultSiteContent, productionEmail:'', ...await readStoredContent()});
}
