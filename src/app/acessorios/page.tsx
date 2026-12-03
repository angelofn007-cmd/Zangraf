import {connection} from 'next/server';
import {CatalogPage} from '@/components/catalog-page';
import {getProducts} from '@/lib/server/catalog';

export const metadata = {title: 'Acessórios'};

export default async function Accessories() {
  await connection();
  const products = (await getProducts()).filter(product => product.kind === 'accessory');
  return <CatalogPage path="/acessorios" title="Pequenos detalhes." accent="Novas possibilidades." products={products}/>;
}
