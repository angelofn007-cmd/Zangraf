'use client';
import {usesAlbumLayout,usesSinglePhoto} from '@/lib/products';

import {useEffect, useState} from 'react';
import Link from 'next/link';
import {Minus, Plus, Trash2, ArrowRight, ArrowUpRight, ShoppingBag, CircleAlert} from 'lucide-react';
import {readCart, writeCart, fetchCatalog, refreshCartProducts, cartTotals, CART_KEY, type CartItem, type CartIssue} from '@/lib/cart';
import {ProductVisual} from './product-card';
import {CameraArt} from './camera-art';

const money = new Intl.NumberFormat('pt-BR', {style: 'currency', currency: 'BRL'});
const ISSUE_TEXT: Record<CartIssue, string> = {
 unavailable: 'Este produto não está mais disponível. Remova o item para continuar.',
 'no-price': 'Este item não tem preço definido e não pode ser pago pelo site. Solicite um orçamento na página do produto ou remova-o.',
 'needs-design': 'Personalize este álbum no diagramador antes de finalizar o pedido.',
};

export function Cart() {
 const [items, setItems] = useState<CartItem[]>([]);
 const [ready, setReady] = useState(false);
 const [error, setError] = useState('');
 const [notice, setNotice] = useState('');
 useEffect(() => {
  let active = true;
  try {setItems(readCart());} catch {setError('Não foi possível carregar o carrinho neste navegador.');}
  setReady(true);
  // Confere os produtos com o catálogo atual (preços e opções), mantendo o mesmo item para o álbum continuar ligado.
  void fetchCatalog().then(catalog => {
   if (!active) return;
   try {
    const latest = readCart();
    const {items: next, changed} = refreshCartProducts(latest, catalog);
    if (!changed) return;
    const before = cartTotals(latest).lines.map(line => line.unitCents);
    const after = cartTotals(next).lines.map(line => line.unitCents);
    writeCart(next); setItems(next);
    if (before.some((price, index) => price !== after[index])) setNotice('Atualizamos os valores de acordo com o catálogo atual.');
   } catch { /* Sem armazenamento: segue com a cópia guardada. */ }
  });
  // Mudanças feitas em outra aba (ex.: álbum salvo no diagramador).
  const onStorage = (event: StorageEvent) => { if (event.key === null || event.key === CART_KEY) { try { setItems(readCart()); } catch { /* ignora */ } } };
  window.addEventListener('storage', onStorage);
  return () => { active = false; window.removeEventListener('storage', onStorage); };
 }, []);
 function update(next: CartItem[]) {
  try {writeCart(next); setItems(next); setError('');}
  catch {setError('Não foi possível atualizar o carrinho. Tente novamente.');}
 }
 if (!ready) return <p role="status">Carregando suas escolhas…</p>;
 const totals = cartTotals(items);
 const {quantity, subtotalCents: subtotal, quoted, blocked} = totals;
 return <>{error && <p role="alert" className="zg-config-error">{error}</p>}{notice && <p role="status" className="zg-cart-demo">{notice}</p>}{items.length ? <div className="zg-cart-layout"><div className="zg-cart-items">{totals.lines.map(({item, product, unitCents, lineCents, issue}, index) => {
  if (!product) return <article className="zg-cart-item" key={item.id} style={{['--i' as string]: String(index)}}><div><h2>Produto indisponível</h2><p>Remova este item para continuar.</p><button type="button" className="back" onClick={() => update(items.filter(entry => entry.id !== item.id))}><Trash2 size={14}/> Remover</button></div></article>;
  const isAlbum = usesAlbumLayout(product);
  const single = usesSinglePhoto(product);
  const productHref = ((!product.kind||product.kind==='album') ? '/albuns/' : '/produtos/') + product.id;
  return <article className="zg-cart-item" key={item.id} style={{['--i' as string]: String(index)}}><Link href={productHref} className="zg-cart-picture" aria-label={'Ver ' + product.name}><ProductVisual product={product}/></Link><div className="zg-cart-item-copy">{!isAlbum && <span className="zg-eyebrow">{product.kind==='kit' ? 'KIT LAYFLAT' : product.kind === 'case' ? 'ESTOJO' : 'ACESSÓRIO'}</span>}<h2>{product.name}</h2><p>{Object.values(item.configuration).filter(Boolean).join(' · ') || 'Sem opções adicionais'}</p>{product.isDemo && <span className="zg-cart-demo">Modelo conceitual · disponibilidade a confirmar</span>}{issue && <p className="zg-config-error" role="note"><CircleAlert size={13} aria-hidden="true"/> {issue === 'needs-design' && single ? 'Coloque sua foto no diagramador antes de finalizar o pedido.' : ISSUE_TEXT[issue]}{issue === 'no-price' && <> <Link href={productHref}>Solicitar orçamento</Link></>}</p>}{(isAlbum || single) && <Link className="zg-cart-diagram" href={'/diagramador?item=' + encodeURIComponent(item.id) + (item.layoutProjectId ? '&projeto=' + encodeURIComponent(item.layoutProjectId) : '')}>{item.layoutProjectId ? (single ? 'Editar minha foto' : 'Continuar meu álbum') : (single ? 'Colocar minha foto' : 'Personalizar no diagramador')}<ArrowUpRight size={14}/></Link>}<div className="zg-cart-item-actions"><div className="zg-cart-quantity" aria-label={'Quantidade de ' + product.name}><button type="button" aria-label={'Diminuir quantidade de ' + product.name} disabled={item.quantity === 1} onClick={() => update(items.map(entry => entry.id === item.id ? {...entry, quantity: entry.quantity - 1} : entry))}><Minus size={13}/></button><span aria-live="polite">{item.quantity}</span><button type="button" aria-label={'Aumentar quantidade de ' + product.name} disabled={item.quantity === 99} onClick={() => update(items.map(entry => entry.id === item.id ? {...entry, quantity: entry.quantity + 1} : entry))}><Plus size={13}/></button></div><button type="button" className="zg-cart-remove" aria-label={'Remover ' + product.name + ' do carrinho'} onClick={() => update(items.filter(entry => entry.id !== item.id))}><Trash2 size={13}/><span>Remover</span></button><span className="zg-cart-line-price">{unitCents !== null ? money.format(lineCents! / 100) : 'Sob consulta'}</span></div></div></article>;
 })}</div><aside className="zg-order-summary"><h2>Suas escolhas.</h2><dl><div><dt>Produtos</dt><dd>{quantity} {quantity === 1 ? 'unidade' : 'unidades'}</dd></div><div><dt>{quoted ? 'Subtotal com preço definido' : 'Subtotal'}</dt><dd>{subtotal ? money.format(subtotal / 100) : 'Sob consulta'}</dd></div>{quoted > 0 && <div><dt>Itens sob consulta</dt><dd>{quoted}</dd></div>}<div><dt>Frete</dt><dd>Calculado na entrega</dd></div></dl><div className="zg-cart-total"><span>Total estimado</span><strong>{quoted ? 'Sob consulta' : money.format(subtotal / 100)}</strong></div>{blocked ? <><p role="note"><CircleAlert size={13} aria-hidden="true"/> Antes de finalizar, resolva os itens marcados no carrinho.</p><button type="button" className="button zg-button" disabled>Finalizar pedido <ArrowRight size={16}/></button></> : <Link className="button zg-button" href="/pagamento">Finalizar pedido <ArrowRight size={16}/></Link>}<Link className="zg-quiet-link" href="/albuns">Continuar explorando <ArrowUpRight size={14}/></Link><CameraArt/></aside></div> : <div className="zg-empty-collection zg-cart-empty"><ShoppingBag size={34} strokeWidth={1}/><h2>Seu carrinho está esperando uma história.</h2><Link className="button zg-button" href="/albuns">Explorar álbuns <ArrowRight size={16}/></Link></div>}</>;
}
