import {Cart} from '@/components/cart';
export const metadata = {title: 'Carrinho'};
export default function Page() {
 return <section className="zg-section zg-cart-page">
  <header className="zg-cart-head">
   <h1>Quase lá.<br/><em>Vamos revisar?</em></h1>
  </header>
  <Cart/>
 </section>;
}
