'use client';
import {usesAlbumLayout,usesSinglePhoto} from '@/lib/products';
import {markStudioOpening} from '@/components/studio-opening';

import './product.css';
import {useRef, useState, type CSSProperties} from 'react';
import Link from 'next/link';
import {useRouter} from 'next/navigation';
import {ArrowRight, ArrowUpRight, Check, Minus, Plus, ShoppingBag} from 'lucide-react';
import type {Product, Configuration} from '@/lib/products';
import {addToCart} from '@/lib/cart';
import {productPrice,minimumProductPrice} from '@/lib/pricing';
import {ProductGallery} from './product-gallery';
import {CameraArt} from './camera-art';
import {FinishPreview} from './finish-preview';
import {productSheetOptions, ALBUM_STOCK_OPTIONS} from '@/lib/album-options';
import type {PrintModel} from '@/lib/diagrammer-models';

const money = new Intl.NumberFormat('pt-BR', {style: 'currency', currency: 'BRL'});
type Field = {key: keyof Configuration; label: string; options: string[]};
/** Espessura de cada lâmina, usada no desenho do álbum. */
const SHEET_MM: Record<string, number> = {'500 g': .6, '800 g': 1};

/** Link para pedir orçamento de um produto sem preço (WhatsApp ou e-mail da Zangraf, se cadastrados). */
function quoteHref(contact: {whatsapp?: string; email?: string} | undefined, product: Product, values: Configuration) {
 const text = `Olá! Gostaria de um orçamento para ${product.name}${Object.values(values).filter(Boolean).length ? ' (' + Object.values(values).filter(Boolean).join(' · ') + ')' : ''}.`;
 if (contact?.whatsapp) return 'https://wa.me/' + contact.whatsapp + '?text=' + encodeURIComponent(text);
 if (contact?.email) return 'mailto:' + contact.email + '?subject=' + encodeURIComponent('Orçamento: ' + product.name) + '&body=' + encodeURIComponent(text);
 return null;
}

export function Configurator({product, models = [], contact}: {product: Product; models?: PrintModel[]; contact?: {whatsapp?: string; email?: string}}) {
 const router = useRouter();
 const isAlbum = usesAlbumLayout(product);
 // Foto única (bolacha, quadro…): também abre no diagramador, mas sem lâminas, capa ou modelo de produção do admin.
 const single = usesSinglePhoto(product);
 const designed = isAlbum || single;
 const categoryHref = product.kind==='kit' ? '/kits-layflat' : isAlbum ? '/albuns' : product.kind === 'case' ? '/estojos' : '/acessorios';
 const categoryName = product.kind==='kit' ? 'Kits Layflat' : isAlbum ? 'Álbuns' : product.kind === 'case' ? 'Estojos' : 'Acessórios';
 const physicalSizes = product.printSizes ?? [];
 const fields = ([
  {key: 'size', label: 'Formato', options: physicalSizes.length ? physicalSizes.map(size => size.label) : product.options.sizes},
  {key: 'stock', label: 'Gramatura', options: isAlbum ? ALBUM_STOCK_OPTIONS : []},
  {key: 'sheets', label: 'Lâminas', options: isAlbum ? productSheetOptions(product) : product.options.sheets},
  {key: 'cover', label: isAlbum ? 'Capa' : 'Material', options: product.options.covers},
  {key: 'finish', label: 'Textura da página', options: product.options.finishes},
 ] satisfies Field[]).filter(item => item.options.length) as Field[];
 const choices = fields.filter(item => item.options.length > 1);
 // Opção única já vem escolhida; nos álbuns o controle de lâminas começa no mínimo. O resto é escolha do cliente.
 const [values, setValues] = useState<Configuration>(() => Object.fromEntries((isAlbum ? ['size','stock','sheets','cover','finish'] : ['size','sheets','cover','finish']).map(key => {
  const field = fields.find(item => item.key === key);
  return [key, field && (field.options.length === 1 || (isAlbum && key === 'sheets')) ? field.options[0] : ''];
 })) as Configuration);
 const [savedItemId, setSavedItemId] = useState('');
 const [error, setError] = useState('');
 const [missing, setMissing] = useState<keyof Configuration | ''>('');
 const panel = useRef<HTMLDivElement>(null);
 const selectedPrice=productPrice(product,values);
 const completeSelection=fields.every(field=>!!values[field.key]);
 const displayedPrice=selectedPrice??(completeSelection?null:minimumProductPrice(product,values));
 const hasPrice=displayedPrice!==null;
 const chosenSize = physicalSizes.find(size => size.label === values.size);
 const chosenModel = models.find(model => model.sizeLabel === values.size);
 const chosenVariant = chosenModel?.variants.find(variant => variant.sheets === Number.parseInt(values.sheets, 10) && variant.stock === values.stock);
 const canDiagram = single ? !!chosenSize : isAlbum && !!chosenSize && !!chosenVariant;
 // Sem preço final (sob consulta ou modelo conceitual) o pedido não passaria no pagamento: oferece orçamento.
 const quoteOnly = completeSelection && selectedPrice === null;
 const quoteLink = quoteOnly ? quoteHref(contact, product, values) : null;
 function save(openEditor: boolean) {
  const pending = choices.find(field => !values[field.key]);
  if (pending) {
   setMissing(pending.key);
   const group = panel.current?.querySelector<HTMLElement>(`[data-field="${pending.key}"]`);
   group?.querySelector('input')?.focus({preventScroll: true});
   group?.scrollIntoView({block: 'center', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'});
   return;
  }
  if (!completeSelection || (designed && !canDiagram)) {
   setError('Esta combinação ainda não tem as medidas de impressão cadastradas. Escolha outro modelo ou entre em contato com a Zangraf.');
   return;
  }
  try {
   const itemId = addToCart(product, values, {separate: designed});
   setSavedItemId(itemId);
   setError('');
   if (openEditor) { markStudioOpening(); router.push('/diagramador?item=' + encodeURIComponent(itemId)); }
  } catch (failure) {
   setError(failure instanceof Error ? failure.message : 'Não foi possível guardar a configuração. Tente novamente.');
  }
 }
 function choose(key: keyof Configuration, option: string) {
  setValues(previous => ({...previous, [key]: option}));
  setMissing(current => current === key ? '' : current);
  setError('');
 }
 const unavailable = designed && completeSelection && !canDiagram && !quoteOnly;
 const [title, ...subtitle] = product.name.replace(/(\d) × (\d+) cm/g, '$1\u00a0×\u00a0$2\u00a0cm').split(' · ');
 const fixed = fields.filter(field => field.options.length === 1 && !product.name.includes(field.options[0]));
 const sheetOptions = fields.find(field => field.key === 'sheets')?.options ?? [];
 const sheetIndex = Math.max(0, sheetOptions.indexOf(values.sheets));
 const sheetCount = Number.parseInt(values.sheets, 10) || 0;
 const bookStyle = {'--pages': Math.max(5, Math.round(sheetCount * (SHEET_MM[values.stock ?? ''] ?? .6) * .9)) + 'px', '--leaf': values.stock === '800 g' ? '4px' : '3px'} as CSSProperties;

 const glossOption = product.options.finishes.find(option => /brilh/i.test(option));
 const matteOption = product.options.finishes.find(option => /fosc/i.test(option));

 function renderField(field: Field) {
  if (isAlbum && field.key === 'sheets') return <div className="zp-field" key={field.key} data-field={field.key}>
   <div className="zp-field-head"><label htmlFor="zp-sheets">{field.label}</label></div>
   <div className="zp-sheets">
    <div className="zp-sheets-top">
     <p className="zp-sheets-count"><strong>{sheetCount}</strong><span>{sheetCount * 2} páginas</span></p>
     <div className="zp-book" style={bookStyle} aria-hidden="true"><i/><b/><i/></div>
    </div>
    <div className="zp-slider">
     <button type="button" aria-label="Menos lâminas" disabled={sheetIndex === 0} onClick={() => choose('sheets', sheetOptions[sheetIndex - 1])}><Minus size={16}/></button>
     <input id="zp-sheets" type="range" min={0} max={sheetOptions.length - 1} step={1} value={sheetIndex} aria-valuetext={`${sheetCount} lâminas, ${sheetCount * 2} páginas`} style={{'--fill': sheetIndex / (sheetOptions.length - 1) * 100 + '%'} as CSSProperties} onChange={event => choose('sheets', sheetOptions[Number(event.target.value)])}/>
     <button type="button" aria-label="Mais lâminas" disabled={sheetIndex === sheetOptions.length - 1} onClick={() => choose('sheets', sheetOptions[sheetIndex + 1])}><Plus size={16}/></button>
    </div>
   </div>
  </div>;
  const hint = missing === field.key;
  return <fieldset className={'zp-field' + (hint ? ' is-missing' : '')} key={field.key} data-field={field.key}>
   <legend className="zp-field-head">{field.label}{hint && <em role="alert">Escolha uma opção</em>}</legend>
   <div className="zp-options">{field.options.map(option => {
    const size = field.key === 'size' ? physicalSizes.find(item => item.label === option) : null;
    const finish = field.key === 'finish' ? (/brilh/i.test(option) ? 'gloss' : /fosc/i.test(option) ? 'matte' : '') : '';
    return <label key={option} className="zp-option">
     <input type="radio" name={'zp-' + field.key} value={option} checked={values[field.key] === option} onChange={() => choose(field.key, option)}/>
     {size && <span className="zp-format" style={{aspectRatio: size.widthMm / size.heightMm}} aria-hidden="true"/>}
     {field.key === 'stock' && SHEET_MM[option] && <span className="zp-leaf" style={{'--mm': SHEET_MM[option]} as CSSProperties} aria-hidden="true"/>}
     {finish && <span className={'zp-swatch ' + finish} aria-hidden="true"/>}
     <span className="zp-option-text">{option}{field.key === 'stock' && SHEET_MM[option] && <small>{String(SHEET_MM[option]).replace('.', ',')} mm por lâmina</small>}{finish && <small>{finish === 'gloss' ? 'Cores vivas, reflete a luz' : 'Sem reflexo, toque suave'}</small>}</span>
     <Check className="zp-check" size={16} strokeWidth={2.4} aria-hidden="true"/>
    </label>;
   })}</div>
   {glossOption && matteOption && field.key === 'finish' && <FinishPreview gloss={glossOption} matte={matteOption} value={values.finish} onPick={option => choose('finish', option)}/>}
  </fieldset>;
 }

 return <section className="zg-section zp">
  <nav className="zp-crumbs" aria-label="Caminho da página"><Link href="/">Início</Link><span aria-hidden="true">/</span><Link href={categoryHref}>{categoryName}</Link><span className="sr-only" aria-current="page">{product.name}</span></nav>
  <div className="zp-grid">
   <div className="zp-visual"><ProductGallery key={product.id} product={product}/>{!product.imageUrl && <p className="zp-note">Ilustração conceitual.</p>}</div>
   <div className="zp-panel" ref={panel}>
    <header className="zp-head"><h1>{title}{subtitle.length > 0 && <em>{subtitle.join(' · ')}</em>}</h1>{product.description && <ProductDescription text={product.description}/>}
     {fixed.length > 0 && <ul className="zp-tags">{fixed.map(field => <li key={field.key}>{field.options[0]}</li>)}</ul>}
     {product.isDemo && <p className="zp-note">Modelo conceitual. Opções e disponibilidade serão confirmadas pela Zangraf.</p>}
    </header>
    {savedItemId ? <div className="zp-saved" role="status"><CameraArt/><h2>{isAlbum ? 'Sua próxima história começou.' : 'Tudo certo com sua escolha.'}</h2><p>Está guardado no carrinho.</p>{canDiagram && <Link className="button zg-button" href={'/diagramador?item=' + encodeURIComponent(savedItemId)} onClick={() => markStudioOpening()}>{single ? 'Colocar minha foto' : 'Criar meu álbum'} <ArrowUpRight size={17}/></Link>}<Link className={canDiagram ? 'zp-secondary' : 'button zg-button'} href="/carrinho">Ver carrinho <ArrowRight size={16}/></Link></div> : <>
     {choices.length > 0 && <div className="zp-fields">{choices.map(renderField)}</div>}
     {error && <p role="alert" className="zg-config-error">{error}</p>}
     {unavailable && <p className="zp-note" role="status">Esta combinação ainda não está disponível. Escolha outra ou fale com a Zangraf.</p>}
     <div className="zp-buy">
      <p className="zp-price" aria-live="polite">{hasPrice && selectedPrice === null && <small>A partir de</small>}<strong key={String(displayedPrice)}>{hasPrice ? money.format(displayedPrice! / 100) : 'Sob consulta'}</strong></p>
      {quoteOnly ? (quoteLink && <a className="button zg-button" href={quoteLink} target={quoteLink.startsWith('http') ? '_blank' : undefined} rel="noopener noreferrer">Solicitar orçamento <ArrowUpRight size={17}/></a>) : <button type="button" className="button zg-button" disabled={unavailable} onClick={() => save(designed)}>{isAlbum ? 'Criar meu álbum' : single ? 'Colocar minha foto' : 'Adicionar ao carrinho'} <ArrowRight size={17}/></button>}
     </div>
     {quoteOnly && !quoteLink && <p className="zp-note">Entre em contato com a Zangraf para um orçamento.</p>}
     {designed && !quoteOnly && !unavailable && <button type="button" className="zp-secondary" onClick={() => save(false)}><ShoppingBag size={15}/> Guardar para criar depois</button>}
    </>}
   </div>
  </div>
 </section>;
}

/** Descrição resumida (2 linhas no celular, 3 no computador) com "Ler mais"; o texto inteiro continua na página para buscadores. */
function ProductDescription({text}: {text: string}) {
 const [open, setOpen] = useState(false);
 const long = text.length > 140;
 return <div className="zp-desc" data-open={open || !long}><p id="zp-desc-text">{text}</p>{long && <button type="button" aria-expanded={open} aria-controls="zp-desc-text" onClick={() => setOpen(value => !value)}>{open ? 'Ler menos' : 'Ler mais'}</button>}</div>;
}
