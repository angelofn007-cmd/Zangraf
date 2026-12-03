import type {MetadataRoute} from 'next';
import {getProducts} from '@/lib/server/catalog';
import {isPublicSite, siteUrl} from '@/lib/site-url';

export const dynamic = 'force-dynamic';

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  if (!isPublicSite()) return [];
  const base = siteUrl();
  const products = await getProducts().catch(() => []);
  return [
    ...['', '/albuns', '/estojos', '/acessorios', '/kits-layflat', '/privacidade', '/termos', '/trocas-e-reembolsos', '/cookies', '/direitos-autorais'].map(path => ({url: base + path})),
    ...products.filter(product => !product.isDemo).map(product => ({url: base + (!product.kind || product.kind === 'album' ? '/albuns/' : '/produtos/') + product.id})),
  ];
}
