import {connection} from 'next/server';
import {CatalogPage} from '@/components/catalog-page';
import {getProducts} from '@/lib/server/catalog';

export const metadata = {title: 'Álbuns fotográficos'};

export default async function Albums() {
  await connection();
  const products = (await getProducts()).filter(product => !product.kind || product.kind === 'album');
  return <CatalogPage path="/albuns" title="Fotografias que pedem" accent="para ser folheadas." products={products}/>;
}
