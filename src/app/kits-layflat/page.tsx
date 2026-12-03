import {connection} from 'next/server';
import {CatalogPage} from '@/components/catalog-page';
import {getProducts} from '@/lib/server/catalog';

export const metadata={title:'Kits Layflat'};

export default async function Kits() {
  await connection();
  const products = (await getProducts()).filter(product => product.kind === 'kit');
  return <CatalogPage path="/kits-layflat" title="Uma história." accent="Todos os detalhes." products={products}/>;
}
