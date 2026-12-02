import type {MetadataRoute} from 'next';
import {isPublicSite, siteUrl} from '@/lib/site-url';

export const dynamic = 'force-dynamic';

export default function robots(): MetadataRoute.Robots {
  if (!isPublicSite()) return {rules: {userAgent: '*', disallow: '/'}};
  return {
    rules: {userAgent: '*', allow: ['/', '/api/catalogo/fotos/'], disallow: ['/api/', '/admin', '/minha-conta', '/carrinho', '/pagamento', '/diagramador', '/aprovar', '/entrar', '/criar-conta']},
    sitemap: siteUrl() + '/sitemap.xml',
  };
}
