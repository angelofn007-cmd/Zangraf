import {connection} from 'next/server';
import {CatalogPage} from '@/components/catalog-page';
import {getProducts} from '@/lib/server/catalog';

export const metadata = {title: 'Estojos para álbuns'};

export default async function Cases() {
  await connection();
  const products = (await getProducts()).filter(product => product.kind === 'case');
  return <CatalogPage path="/estojos" title="A história começa" accent="antes de abrir." products={products}/>;
}
