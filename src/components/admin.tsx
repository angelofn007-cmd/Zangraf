'use client';
import {usesAlbumLayout} from '@/lib/products';

import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {ArrowDownLeft, ArrowUpRight, BadgeCheck, Check, ChevronRight, Copy, CreditCard, ExternalLink, Factory, FileText, Flag, House, KeyRound, LayoutDashboard, Mail, MessageCircle, Package, Pencil, Phone, Plus, RefreshCw, Search, Settings2, ShieldCheck, ShieldMinus, ShieldPlus, Trash2, Truck, Users, Wallet, X} from 'lucide-react';
import {defaultPrintSizes, type Product, type ProductKind} from '@/lib/products';
import {type AdminSiteContent} from '@/lib/site-content';
import {AlbumPriceEditor} from './album-price-editor';
import {minimumProductPrice} from '@/lib/pricing';
import {SignOut} from './login';
import {AdminOrderFiles} from './admin-order-files';
import {AdminOrderAcceptances} from './admin-order-acceptances';
import './admin-workspace.css';
import './admin.css';
import {ProductPhotoEditor} from './product-photo-editor';
import {adminApi as api, Chips, money, PaperFeed, PrinterLoader} from './admin-ui';
import {AdminDenuncias} from './admin-denuncias';
import {AdminClientes} from './admin-clientes';
import {ProductSaxCodes} from './admin-sax-codes';
import {HomePageEditor, type FanChoice} from './admin-pagina-inicial';
import {AdminProducao, OrderSaxPanel, type OrderSax, type ProducaoStatus} from './admin-producao';

type AdminProduct = Product & {active: boolean};
type User = {id: string; name: string; email: string; admin: boolean; owner?: boolean; created_at: string};
type Order = {id: string; status: string; total_cents: string | null; received_cents: string; customer_name: string; customer_email: string; created_at: string; contact?:{phone?:string;notes?:string;delivery?:string}; items: {productId?:string; product?:{name?:string}; name?:string; quantity?:number; configuration?:Record<string,string>}[]};
type Overview = {
  totals: {products:number;active_products:number;customers:number;orders:number;awaiting_approval:number;received_cents:string};
  orders:Order[]; customers:{id:string;name:string;email:string}[];
  revenue:{month:string;amount_cents:string}[];
  receipts:{id:string;order_id:string;amount_cents:string;method:string;reference:string;paid_at:string}[];
};
const kindNames: Record<ProductKind,string> = {album:'Álbuns',accessory:'Acessórios',case:'Estojos',kit:'Kits Layflat'};
const statuses:Record<string,string> = {draft:'Rascunho',awaiting_payment:'Aguardando pagamento',paid:'Aguardando aprovação',production:'Em produção',shipped:'Enviado',cancelled:'Cancelado'};
const paymentNames:Record<string,string> = {pix:'Pix',transfer:'Transferência',card:'Cartão',cash:'Dinheiro',other:'Outro'};
// Na ordem do uso: o dia a dia em cima, o que quase não se mexe embaixo.
const tabs = [{name:'Visão geral',icon:LayoutDashboard},{name:'Pedidos',icon:FileText},{name:'Produtos',icon:Package},{name:'Clientes',icon:Users},{name:'Financeiro',icon:CreditCard},{name:'Produção',icon:Factory},{name:'Conteúdo',icon:Settings2},{name:'Equipe',icon:ShieldCheck},{name:'Denúncias',icon:Flag}];
type OrderFilter='todos'|'aprovar'|'pagamento'|'producao'|'enviados';
const orderFilters:{value:OrderFilter;label:string;match:(order:Order)=>boolean}[]=[{value:'todos',label:'Todos',match:()=>true},{value:'aprovar',label:'Para aprovar',match:order=>order.status==='paid'},{value:'pagamento',label:'Aguardando pagamento',match:order=>order.status==='awaiting_payment'},{value:'producao',label:'Em produção',match:order=>order.status==='production'},{value:'enviados',label:'Enviados',match:order=>order.status==='shipped'}];
/** Busca sem diferença de acento e maiúscula. */
const fold=(text:string)=>text.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
const productHref=(product:Product)=>(!product.kind||product.kind==='album'?'/albuns/':'/produtos/')+product.id;
const tabId=(name:string)=>'ax-tab-'+name.normalize('NFD').replace(/[^a-zA-Z]/g,'').toLowerCase();
type OrderSaxContext={info:Record<string,OrderSax>;connected:boolean;notify:{onNotice:(m:string)=>void;onError:(m:string)=>void};reload:()=>void};

/** `isOwner` é calculado no servidor: o e-mail do administrador principal nunca chega ao navegador. */
export function Admin({catalog,content,user,isOwner}:{catalog:AdminProduct[];content:AdminSiteContent;user:{id:string;name:string;email:string};isOwner:boolean}) {
  const [tab,setTab] = useState('Visão geral');
  const [products,setProducts] = useState(catalog);
  const [overview,setOverview] = useState<Overview|null>(null);
  const [users,setUsers] = useState<User[]>([]);
  const [siteContent,setSiteContent] = useState(content);
  const [draft,setDraft] = useState<AdminProduct|null>(null);
  const [search,setSearch] = useState('');
  const [teamSearch,setTeamSearch] = useState('');
  const [teamSearching,setTeamSearching] = useState(false);
  const [teamResults,setTeamResults] = useState<User[]|null>(null);
  const [kind,setKind] = useState('all');
  const [orderFilter,setOrderFilter] = useState<OrderFilter>('todos');
  const [teamFilter,setTeamFilter] = useState<'todos'|'admins'>('todos');
  const [pending,setPending] = useState(false);
  const [loading,setLoading] = useState(true);
  const [notice,setNotice] = useState('');
  const [error,setError] = useState('');
  const [producao,setProducao] = useState<ProducaoStatus|null>(null);
  const [producaoLoading,setProducaoLoading] = useState(true);
  const [saxInfo,setSaxInfo] = useState<Record<string,OrderSax>>({});
  const tabRefs = useRef<Record<string,HTMLButtonElement|null>>({});
  const onNotice = useCallback((message:string)=>{setError('');setNotice(message)},[]);
  const onError = useCallback((message:string)=>{setNotice('');setError(message)},[]);
  const notify = useMemo(()=>({onNotice,onError}),[onNotice,onError]);
  useEffect(()=>{
    if(tab!=='Equipe')return;
    if(!teamSearch.trim()){setTeamResults(null);setTeamSearching(false);return;}
    let current=true;setTeamSearching(true);
    const timer=setTimeout(()=>{api<{users:User[]}>('equipe?q='+encodeURIComponent(teamSearch.trim())).then(data=>{if(current)setTeamResults(data.users)}).catch(error=>{if(current){setTeamResults([]);setError(error.message)}}).finally(()=>{if(current)setTeamSearching(false)});},250);
    return()=>{current=false;clearTimeout(timer)};
  },[teamSearch,tab,users]);
  const loadSax = useCallback(()=>{api<{orders:Record<string,OrderSax>}>('producao/pedidos').then(data=>setSaxInfo(data.orders)).catch(()=>setSaxInfo({}))},[]);
  const loadProducao = useCallback(()=>{setProducaoLoading(true);api<ProducaoStatus>('producao/status').then(setProducao).catch(()=>setProducao({configured:false,webhook:{configured:false,path:''},defaultClient:null})).finally(()=>setProducaoLoading(false))},[]);
  async function reload() {
    const [newOverview,newUsers] = await Promise.all([api<Overview>('visao'),api<{users:User[]}>('equipe')]);
    setOverview(newOverview);setUsers(newUsers.users);loadSax();
  }
  useEffect(()=>{
    let current=true;
    Promise.all([api<Overview>('visao'),api<{users:User[]}>('equipe')]).then(([data,team])=>{if(current){setOverview(data);setUsers(team.users)}}).catch(error=>{if(current)setError(error.message)}).finally(()=>{if(current)setLoading(false)});
    loadSax();loadProducao();
    return()=>{current=false};
  },[loadSax,loadProducao]);
  async function run(action:()=>Promise<void>,message:string) {
    if(pending)return;
    setPending(true);setError('');setNotice('');
    try {await action();setNotice(message)}catch(error){setError((error as Error).message)}finally{setPending(false)}
  }
  async function saveProduct(product:AdminProduct,message='Produto salvo. O site já está atualizado.') {
    await run(async()=>{
      const result = await api<{product:AdminProduct}>('produtos',{method:'POST',body:JSON.stringify(product)});
      setProducts(current=>current.some(p=>p.id===product.id)?current.map(p=>p.id===product.id?result.product:p):[result.product,...current]);
      setDraft(null);await reload();
    },message);
  }
  function selectTab(name:string){setTab(name);setError('');setNotice('');setSearch('');setOrderFilter('todos')}
  function tabKeys(event:React.KeyboardEvent,index:number){
    const delta=['ArrowDown','ArrowRight'].includes(event.key)?1:['ArrowUp','ArrowLeft'].includes(event.key)?-1:0;
    const target=event.key==='Home'?0:event.key==='End'?tabs.length-1:delta?(index+delta+tabs.length)%tabs.length:-1;
    if(target<0)return;event.preventDefault();selectTab(tabs[target].name);tabRefs.current[tabs[target].name]?.focus();
  }
  const connected=!!producao?.configured&&!!producao.authenticated;
  const saxContext:OrderSaxContext={info:saxInfo,connected,notify,reload:loadSax};
  const query=fold(search.trim());
  // Tipo escolhido ficou sem produtos (todos excluídos): volta a mostrar todos.
  const shownKind = kind==='all'||products.some(p=>(p.kind??'album')===kind)?kind:'all';
  const filtered = products.filter(p=>(shownKind==='all'||(p.kind??'album')===shownKind)&&fold(`${p.name} ${p.category}`).includes(query));
  const kindOptions=[{value:'all',label:'Todos',count:products.length},...(Object.entries(kindNames) as [ProductKind,string][]).map(([k,n])=>({value:k as string,label:n,count:products.filter(p=>(p.kind??'album')===k).length})).filter(option=>option.count>0)];
  const allOrders=overview?.orders??[];
  const filterMatch=orderFilters.find(f=>f.value===orderFilter)!.match;
  const visibleOrders=allOrders.filter(order=>filterMatch(order)&&(!query||fold(`${order.id} ${order.customer_name} ${order.customer_email}`).includes(query)));
  const people=(teamResults??users).filter(person=>teamFilter==='todos'||person.admin);
  const monthKey=new Date().toLocaleDateString('en-CA',{timeZone:'America/Sao_Paulo'}).slice(0,7);
  const thisMonth=Number(overview?.revenue.find(point=>point.month===monthKey)?.amount_cents??0);
  const awaiting=overview?.totals.awaiting_approval??0;
  const newProduct=()=>setDraft({id:crypto.randomUUID(),name:'',description:'',kind:'album',category:'Álbuns',color:'#c7b79b',isDemo:false,active:true,options:{sizes:[],sheets:['15 lâminas'],covers:[],finishes:[]},printSizes:defaultPrintSizes.map(size=>({...size}))});
  const editProduct=(product:AdminProduct)=>setDraft({...product,options:{...product.options},printSizes:product.printSizes?.map(size=>({...size})),albumPricing:product.albumPricing?.map(rule=>({...rule}))});
  // Duplicar: abre o editor com uma cópia (desativada e fora da página inicial); só vira produto ao salvar.
  const duplicateProduct=(product:AdminProduct)=>{const {homeFan:_fan,homeFanImage:_image,homeFeatured:_featured,...rest}=product;editProduct({...rest,id:crypto.randomUUID(),name:product.name+' (cópia)',active:false})};
  return <div className="admin-workspace ax">
    <aside className="aw-sidebar">
      <a className="aw-brand" href="/"><img className="zg-logo-day" src="/brand/zangraf-660.png" alt="Zangraf"/><img className="zg-logo-night" src="/brand/zangraf-noite-660.png" alt="Zangraf"/><span>ADMINISTRAÇÃO</span></a>
      <nav aria-label="Seções administrativas"><div role="tablist" aria-orientation="vertical" aria-label="Seções administrativas" className="ax-tabs">{tabs.map(({name,icon:Icon},index)=><button type="button" role="tab" id={tabId(name)} aria-controls="ax-panel" aria-selected={tab===name} tabIndex={tab===name?0:-1} ref={el=>{tabRefs.current[name]=el}} key={name} className={tab===name?'active':''} onKeyDown={e=>tabKeys(e,index)} onClick={()=>selectTab(name)}><Icon size={18} aria-hidden="true"/>{name}{name==='Pedidos'&&!!awaiting&&<small aria-label={`${awaiting} para aprovar`}>{awaiting}</small>}{name==='Produção'&&producao&&<i className={'ax-dot '+(!producao.configured?'off':connected?'ok':'error')} aria-label={!producao.configured?'não conectada':connected?'conectada':'com problema'}/>}</button>)}</div></nav>
      <div className="aw-profile"><span className="aw-avatar">{user.name.slice(0,1).toUpperCase()}</span><div><strong>{user.name}</strong><small>{isOwner?'Administrador principal':'Administrador'}</small></div><SignOut/></div>
    </aside>
    <main className="aw-main" id="ax-panel" role="tabpanel" aria-labelledby={tabId(tab)} tabIndex={-1}>
      <header className="aw-header"><h1 key={tab}>{tab}</h1><a href="/" className="ax-act" target="_blank" rel="noreferrer">Ver site <ArrowUpRight size={15} aria-hidden="true"/></a></header>
      {error&&<div className="aw-message aw-error" role="alert">{error}<button type="button" aria-label="Fechar aviso" onClick={()=>setError('')}><X size={17}/></button></div>}
      {notice&&<div className="aw-message" role="status"><Check size={17}/>{notice}<button type="button" aria-label="Fechar aviso" onClick={()=>setNotice('')}><X size={17}/></button></div>}
      {loading&&<PrinterLoader label="Carregando…"/>}
      {!loading&&!overview&&!['Clientes','Produção','Conteúdo','Produtos','Denúncias'].includes(tab)&&<div className="aw-panel aw-empty"><h2>Não foi possível carregar os dados.</h2><button className="aw-button" disabled={pending} onClick={()=>run(reload,'Informações atualizadas.')}><RefreshCw size={15} aria-hidden="true"/>Tentar novamente</button></div>}
      {tab==='Visão geral'&&overview&&<>
        <p className="aw-intro">Olá, {user.name.split(' ')[0]}.</p>
        <div className="aw-stats ax-fan">
          <Stat i={0} label="Recebido" value={Number(overview.totals.received_cents)} format={money} detail={thisMonth?`${money(thisMonth)} este mês`:undefined} icon={<ArrowDownLeft size={20}/>} onClick={()=>selectTab('Financeiro')}/>
          <Stat i={1} label="Pedidos" value={overview.totals.orders} detail={awaiting?`${awaiting} para aprovar`:undefined} icon={<FileText size={20}/>} onClick={()=>{selectTab('Pedidos');if(awaiting)setOrderFilter('aprovar')}}/>
          <Stat i={2} label="Produtos no site" value={overview.totals.active_products} detail={overview.totals.products>overview.totals.active_products?`${overview.totals.products-overview.totals.active_products} desativados`:undefined} icon={<Package size={20}/>} onClick={()=>selectTab('Produtos')}/>
          <Stat i={3} label="Clientes" value={overview.totals.customers} icon={<Users size={20}/>} onClick={()=>selectTab('Clientes')}/>
        </div>
        <div className="ax-quick" aria-label="Atalhos">
          {!!awaiting&&<button type="button" className="ax-act ax-act-hot" onClick={()=>{selectTab('Pedidos');setOrderFilter('aprovar')}}><BadgeCheck size={16} aria-hidden="true"/>Aprovar pedidos<small>{awaiting}</small></button>}
          <button type="button" className="ax-act" onClick={newProduct}><Plus size={16} aria-hidden="true"/>Novo produto</button>
          <button type="button" className="ax-act" onClick={()=>selectTab('Financeiro')}><Wallet size={16} aria-hidden="true"/>Registrar recebimento</button>
          <button type="button" className="ax-act" onClick={()=>selectTab('Conteúdo')}><House size={16} aria-hidden="true"/>Página inicial</button>
        </div>
        {producao&&!producaoLoading&&!connected&&<button type="button" className={'ax-banner '+(!producao.configured?'off':'error')} onClick={()=>selectTab('Produção')}><Factory size={18} aria-hidden="true"/><span><strong>{!producao.configured?'Produção não conectada':'Produção com problema'}</strong><small>{!producao.configured?'Configure a integração para gerar OS no SAX.':producao.error??'Confira a conexão.'}</small></span><ChevronRight size={16} aria-hidden="true"/></button>}
        <RevenueChart data={overview.revenue}/>
        <div className="aw-panel"><div className="aw-panel-heading"><h2>Últimos pedidos</h2><button type="button" onClick={()=>selectTab('Pedidos')}>Ver todos <ChevronRight size={15} aria-hidden="true"/></button></div><Orders orders={overview.orders.slice(0,5)} pending={pending} action={async()=>{selectTab('Pedidos')}} compact sax={saxContext}/></div>
      </>}
      {tab==='Produtos'&&<>
        <div className="aw-toolbar"><div className="aw-search"><Search size={17} aria-hidden="true"/><input type="search" aria-label="Buscar produtos" placeholder="Buscar produto" value={search} onChange={e=>setSearch(e.target.value)}/></div><button type="button" className="aw-button" onClick={newProduct}><Plus size={17} aria-hidden="true"/>Novo produto</button></div>
        <div className="ax-subnav"><Chips label="Tipo de produto" value={shownKind} onChange={setKind} options={kindOptions}/></div>
        <div className="aw-panel aw-product-table"><div className="aw-table-heading"><span>Produto</span><span>Tipo</span><span>Preço</span><span>No site</span><span><span className="ax-sr">Ações</span></span></div><div className="ax-fan">{filtered.length?filtered.map((product,index)=><div className="aw-product-row" key={product.id} style={{'--i':Math.min(index,14)} as React.CSSProperties}><div className="aw-product-name"><div className="aw-swatch" style={{background:product.color}}>{product.imageUrl?<img src={product.imageUrl} alt=""/>:<Package size={24}/>}</div><div><strong>{product.name}</strong><small>{product.category}{product.isDemo?' · Ilustrativo':''}</small></div></div><span>{kindNames[product.kind??'album']}</span><span>{minimumProductPrice(product)!==null?(product.albumPricing?.length?'A partir de ':'')+money(minimumProductPrice(product)):'Sob consulta'}</span><span className="ax-switch-cell"><button type="button" role="switch" aria-checked={product.active} aria-label={`Mostrar ${product.name} no site`} className="ax-switch" disabled={pending} onClick={()=>saveProduct({...product,active:!product.active},product.active?'Produto escondido do site.':'Produto de volta ao site.')}><span/></button><small>{product.active?'Ativo':'Oculto'}</small></span><div className="aw-row-actions"><button type="button" className="ax-act" onClick={()=>editProduct(product)}><Pencil size={14} aria-hidden="true"/>Editar</button>{product.active&&<a className="ax-act ax-act-icon" href={productHref(product)} target="_blank" rel="noreferrer" aria-label={`Ver ${product.name} no site`} title="Ver no site"><ExternalLink size={15} aria-hidden="true"/></a>}<button type="button" className="ax-act ax-act-icon" aria-label={`Duplicar ${product.name}`} title="Duplicar" onClick={()=>duplicateProduct(product)}><Copy size={15} aria-hidden="true"/></button><button type="button" className="ax-act ax-act-icon ax-act-danger" disabled={pending} aria-label={`Excluir ${product.name}`} title="Excluir" onClick={()=>{if(window.confirm(`Excluir “${product.name}”? Produtos associados a pedidos ou projetos serão preservados.`))run(async()=>{await api('produtos',{method:'DELETE',body:JSON.stringify({id:product.id})});setProducts(current=>current.filter(p=>p.id!==product.id));await reload()},'Produto excluído.')}}><Trash2 size={15} aria-hidden="true"/></button></div></div>):<div className="aw-empty"><Package size={32}/><h2>{products.length?'Nenhum produto encontrado.':'Nenhum produto ainda.'}</h2>{!products.length&&<button type="button" className="aw-button" onClick={newProduct}><Plus size={17} aria-hidden="true"/>Novo produto</button>}</div>}</div></div>
      </>}
      {tab==='Pedidos'&&overview&&<div className="aw-panel">
        <div className="ax-orders-head"><Chips label="Filtrar pedidos" value={orderFilter} onChange={setOrderFilter} options={orderFilters.map(f=>({value:f.value,label:f.label,count:allOrders.filter(f.match).length}))}/><button type="button" className="ax-act" disabled={pending} onClick={()=>run(reload,'Pedidos atualizados.')}><RefreshCw size={14} aria-hidden="true"/>Atualizar</button></div>
        <div className="ax-toolbar"><label className="aw-search ax-search"><Search size={17} aria-hidden="true"/><span className="ax-sr">Buscar pedidos</span><input type="search" placeholder="Cliente, e-mail ou número do pedido" value={search} onChange={e=>setSearch(e.target.value)}/></label></div>
        <Orders orders={visibleOrders} filtered={allOrders.length>0} pending={pending} sax={saxContext} action={async(order,status)=>{if(window.confirm(status==='production'?'O álbum foi revisado e está aprovado para produção?':status==='shipped'?'Confirmar que este pedido foi enviado?':'Cancelar este pedido?'))await run(async()=>{await api('pedidos',{method:'PATCH',body:JSON.stringify({id:order.id,status})});await reload()},'Pedido atualizado.')}}/>
      </div>}
      {tab==='Financeiro'&&overview&&<>
        <div className="aw-stats aw-finance-stat"><Stat i={0} label="Recebido" value={Number(overview.totals.received_cents)} format={money} icon={<ArrowDownLeft size={20}/>}/><Stat i={1} label="Este mês" value={thisMonth} format={money} icon={<Wallet size={20}/>}/></div>
        <div className="aw-panel"><div className="aw-panel-heading"><h2>Registrar recebimento</h2></div><ReceiptForm orders={overview.orders} pending={pending} save={body=>run(async()=>{await api('recebimentos',{method:'POST',body:JSON.stringify(body)});await reload()},'Recebimento registrado.')}/></div>
        <RevenueChart data={overview.revenue}/>
        <div className="aw-panel"><div className="aw-panel-heading"><h2>Últimos recebimentos</h2></div>{overview.receipts.length?overview.receipts.map(receipt=><div className="aw-simple-row" key={receipt.id}><div><strong>{money(receipt.amount_cents)}</strong><small>Pedido #{receipt.order_id.slice(0,8)} · {paymentNames[receipt.method]??receipt.method}</small></div><span className="ax-mono">{receipt.reference}</span><span>{new Date(receipt.paid_at).toLocaleDateString('pt-BR',{timeZone:'America/Sao_Paulo'})}</span></div>):<div className="aw-empty"><p>Nenhum recebimento registrado.</p></div>}</div>
      </>}
      {tab==='Denúncias'&&<AdminDenuncias {...notify}/>}
      {tab==='Clientes'&&<AdminClientes connected={producao?connected:null} onNotice={onNotice} onError={onError}/>}
      {tab==='Produção'&&<AdminProducao status={producao} statusLoading={producaoLoading} onRefreshStatus={loadProducao} notify={notify}/>}
      {tab==='Conteúdo'&&<HomePageEditor products={products} pending={pending} onSave={(fan:FanChoice[],featured:string[])=>run(async()=>{await api('pagina-inicial',{method:'PUT',body:JSON.stringify({fan,featured})});setProducts(current=>current.map(product=>{const {homeFan:_f,homeFanImage:_i,homeFeatured:_d,...rest}=product;const slot=fan.findIndex(choice=>choice?.id===product.id),order=featured.indexOf(product.id);return {...rest,...(slot>=0?{homeFan:(slot+1) as 1|2|3,...(fan[slot]?.image?{homeFanImage:fan[slot]!.image}:{})}:{}),...(order>=0?{homeFeatured:order+1}:{})}}))},'Página inicial salva. O site já está atualizado.')}/>}
      {tab==='Conteúdo'&&<ContentForm content={siteContent} pending={pending} save={data=>run(async()=>{const result=await api<{content:AdminSiteContent}>('conteudo',{method:'PUT',body:JSON.stringify(data)});setSiteContent(result.content)},'Conteúdo publicado no site.')}/>}
      {tab==='Equipe'&&<div className="aw-panel">
        <div className="ax-orders-head"><Chips label="Filtrar pessoas" value={teamFilter} onChange={setTeamFilter} options={[{value:'todos',label:'Todos',count:(teamResults??users).length},{value:'admins',label:'Administradores',count:(teamResults??users).filter(person=>person.admin).length}]}/></div>
        <div className="ax-toolbar"><label className="aw-search ax-search"><Search size={17} aria-hidden="true"/><span className="ax-sr">Buscar por nome ou e-mail</span><input type="search" placeholder="Buscar por nome ou e-mail" value={teamSearch} onChange={e=>setTeamSearch(e.target.value)}/></label></div>
        {teamSearching&&<PaperFeed label="Buscando"/>}
        {(teamResults??users).length===500&&<p className="ax-note" role="status">Mostrando os 500 primeiros. Busque pelo nome para achar outra pessoa.</p>}
        {!teamSearching&&people.length===0&&<div className="aw-empty"><Users size={32} aria-hidden="true"/><h2>Ninguém encontrado.</h2></div>}
        <div className="ax-fan">{!teamSearching&&people.map((person,index)=>{const canToggle=person.id!==user.id&&!(person.admin&&(!isOwner||person.owner===true));return <div className="aw-simple-row aw-team-row" key={person.id} style={{'--i':Math.min(index,12)} as React.CSSProperties}><span className="aw-avatar" aria-hidden="true">{person.name.slice(0,1).toUpperCase()}</span><div><strong>{person.name}{person.id===user.id?' (você)':''}</strong><small>{person.email}</small></div><span className={`aw-badge ${person.admin?'positive':'muted'}`}>{person.owner?'Administrador principal':person.admin?'Administrador':'Cliente'}</span><div className="aw-row-actions aw-team-actions"><button type="button" disabled={pending} className="ax-act" title="Envia ao e-mail da pessoa um link para ela criar uma senha nova" onClick={()=>{if(window.confirm(`Enviar um link de nova senha para o e-mail de ${person.name} (${person.email})?\n\nConfirme antes, pelo WhatsApp ou e-mail, que é a própria pessoa pedindo.`))run(async()=>{await api('equipe/senha',{method:'POST',body:JSON.stringify({userId:person.id})})},`Link de nova senha enviado para ${person.email}. Vale por 1 hora.`)}}><KeyRound size={14} aria-hidden="true"/>Nova senha</button>{canToggle&&<button type="button" disabled={pending} className={'ax-act'+(person.admin?' ax-act-danger':' ax-act-strong')} onClick={()=>{if(window.confirm(person.admin?`Remover o acesso administrativo de ${person.name}?`:`Confirma que a conta ${person.email}, ID ${person.id}, pertence à pessoa que deseja autorizar? Ela poderá gerenciar produtos, pedidos, valores e outros administradores.`))run(async()=>{await api('equipe',{method:'PATCH',body:JSON.stringify({userId:person.id,admin:!person.admin})});await reload()},'Permissões atualizadas.')}}>{person.admin?<><ShieldMinus size={14} aria-hidden="true"/>Remover acesso</>:<><ShieldPlus size={14} aria-hidden="true"/>Tornar administrador</>}</button>}</div></div>})}</div>
      </div>}
    </main>
    {draft&&<ProductEditor product={draft} isNew={!products.some(p=>p.id===draft.id)} error={error} pending={pending} onClose={()=>setDraft(null)} onSave={product=>saveProduct(product)}/>}
  </div>;
}
/** Número que conta do zero até o valor ao aparecer (sem animação para quem prefere menos movimento). */
function CountUp({value,format}:{value:number;format:(n:number)=>string}){
  const calm=()=>typeof window==='undefined'||window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const [shown,setShown]=useState(()=>calm()?value:0);
  const from=useRef(shown);
  useEffect(()=>{
    if(calm()){from.current=value;setShown(value);return}
    let frame=0;const start=performance.now(),origin=from.current;
    const step=(now:number)=>{const k=Math.min(1,(now-start)/900),current=origin+(value-origin)*(1-Math.pow(1-k,3));from.current=current;setShown(current);if(k<1)frame=requestAnimationFrame(step)};
    frame=requestAnimationFrame(step);return()=>cancelAnimationFrame(frame);
  },[value]);
  return <><span aria-hidden="true">{format(shown)}</span><span className="ax-sr">{format(value)}</span></>;
}
const whole=(n:number)=>Math.round(n).toLocaleString('pt-BR');
function Stat({label,value,format=whole,detail,icon,i=0,onClick}:{label:string;value:number;format?:(n:number)=>string;detail?:string;icon:React.ReactNode;i?:number;onClick?:()=>void}){
  const body=<><div><span>{label}</span>{icon}</div><strong><CountUp value={value} format={format}/></strong>{detail&&<small>{detail}</small>}</>;
  return onClick?<button type="button" className="aw-stat ax-stat-link" style={{'--i':i} as React.CSSProperties} onClick={onClick}>{body}<ChevronRight className="ax-stat-go" size={16} aria-hidden="true"/></button>:<article className="aw-stat" style={{'--i':i} as React.CSSProperties}>{body}</article>;
}
function RevenueChart({data}:{data:Overview['revenue']}) {
  const max=Math.max(...data.map(point=>Number(point.amount_cents)),1);
  return <div className="aw-panel"><div className="aw-panel-heading"><div><h2>Recebimentos</h2><p>Últimos 6 meses</p></div></div><div className="aw-chart" role="img" aria-label="Gráfico dos recebimentos mensais">{data.map((point,index)=><div className={'aw-chart-column'+(index===data.length-1?' is-now':'')} key={point.month} style={{'--i':index} as React.CSSProperties}><span>{money(point.amount_cents)}</span><div className="aw-chart-track"><div style={{height:`${Number(point.amount_cents)/max*100}%`}}/></div><strong>{new Date(point.month+'-15T12:00:00').toLocaleDateString('pt-BR',{month:'short'})}</strong></div>)}</div>{data.every(point=>Number(point.amount_cents)===0)&&<p className="aw-chart-note">Nenhum recebimento neste período.</p>}</div>;
}
/** Link do WhatsApp a partir do telefone do pedido (sem o 55, acrescenta o código do Brasil). */
function whatsappHref(phone:string){const digits=phone.replace(/\D/g,'');return 'https://wa.me/'+(digits.length<=11?'55'+digits:digits)}
function Orders({orders,pending,action,compact=false,filtered=false,sax}:{orders:Order[];pending:boolean;action:(order:Order,status:string)=>Promise<void>;compact?:boolean;filtered?:boolean;sax:OrderSaxContext}) {
  if(!orders.length)return <div className="aw-empty"><FileText size={32}/><h2>{filtered?'Nenhum pedido aqui.':'Nenhum pedido ainda.'}</h2></div>;
  return <div className="ax-fan">{orders.map((order,index)=>{const info=sax.info[order.id];return <details className="aw-order" key={order.id} style={{'--i':Math.min(index,12)} as React.CSSProperties}><summary><div><strong>#{order.id.slice(0,8)}</strong><small>{order.customer_name} · {new Date(order.created_at).toLocaleDateString('pt-BR',{timeZone:'America/Sao_Paulo'})}</small></div>{info?.sax_os&&<span className="aw-badge ax-os-badge" title={info.sax_status??undefined}>OS {info.sax_os}{info.sax_status?' · '+info.sax_status:''}</span>}<span className={`aw-badge ax-status-${order.status} ${['paid','production','shipped'].includes(order.status)?'positive':'muted'}`}>{statuses[order.status]??order.status}</span><strong>{money(order.total_cents)}</strong><ChevronRight size={16}/></summary><div className="aw-order-details">
    <div className="ax-contact"><a className="ax-act" href={'mailto:'+order.customer_email}><Mail size={14} aria-hidden="true"/>{order.customer_email}</a>{order.contact?.phone&&<><a className="ax-act" href={whatsappHref(order.contact.phone)} target="_blank" rel="noreferrer"><MessageCircle size={14} aria-hidden="true"/>WhatsApp</a><a className="ax-act" href={'tel:'+order.contact.phone.replace(/[^+0-9]/g,'')}><Phone size={14} aria-hidden="true"/>{order.contact.phone}</a></>}</div>
    {order.contact?.notes&&<p><strong>Observações do cliente:</strong> {order.contact.notes}</p>}{order.contact?.delivery&&<p>{order.contact.delivery}</p>}{Array.isArray(order.items)&&order.items.map((item,i)=><div key={i}><strong>{item.quantity??1} × {item.product?.name??item.name??item.productId??'Produto'}</strong>{item.configuration&&<p>{Object.values(item.configuration).filter(v=>typeof v==='string').join(' · ')}</p>}</div>)}<div className="ax-order-tools"><AdminOrderFiles orderId={order.id}/><AdminOrderAcceptances orderId={order.id}/></div>{!compact&&<OrderSaxPanel orderId={order.id} status={order.status} info={info} connected={sax.connected} notify={sax.notify} onUpdated={sax.reload}/>}<p>Recebido: {money(order.received_cents)} · Saldo: {order.total_cents===null?'A definir':money(Math.max(0,Number(order.total_cents)-Number(order.received_cents)))}</p><div className="aw-actions">{compact?<button type="button" className="ax-act" onClick={()=>action(order,'')}>Abrir em Pedidos <ChevronRight size={14} aria-hidden="true"/></button>:<>{order.status==='paid'&&<button type="button" disabled={pending} className="aw-button" onClick={()=>action(order,'production')}><BadgeCheck size={16} aria-hidden="true"/>Aprovar para produção</button>}{order.status==='production'&&<button type="button" disabled={pending} className="aw-button" onClick={()=>action(order,'shipped')}><Truck size={16} aria-hidden="true"/>Marcar como enviado</button>}{['draft','awaiting_payment'].includes(order.status)&&Number(order.received_cents)===0&&<button type="button" disabled={pending} className="ax-act ax-act-danger" onClick={()=>action(order,'cancelled')}><X size={14} aria-hidden="true"/>Cancelar pedido</button>}</>}</div></div></details>})}</div>;
}
function ReceiptForm({orders,pending,save}:{orders:Order[];pending:boolean;save:(body:unknown)=>Promise<void>}){
  const payable=orders.filter(order=>order.status==='awaiting_payment'&&order.total_cents!==null&&Number(order.total_cents)>Number(order.received_cents));
  if(!payable.length)return <div className="aw-empty"><p>Nenhum pedido com saldo a receber.</p></div>;
  return <form className="aw-form aw-receipt-form" onSubmit={async e=>{e.preventDefault();const form=e.currentTarget;const data=new FormData(form);await save({orderId:data.get('orderId'),amountCents:Math.round(Number(data.get('amount'))*100),method:data.get('method'),reference:data.get('reference'),paidAt:new Date(String(data.get('paidAt'))+'T00:00:00').toISOString()})}}><label>Pedido<select name="orderId" required>{payable.map(order=><option value={order.id} key={order.id}>#{order.id.slice(0,8)} · {order.customer_name} · Saldo {money(Number(order.total_cents)-Number(order.received_cents))}</option>)}</select></label><label>Valor recebido (R$)<input type="number" name="amount" min="0.01" step="0.01" required/></label><label>Forma<select name="method">{Object.entries(paymentNames).map(([key,value])=><option value={key} key={key}>{value}</option>)}</select></label><label>Data<input type="date" name="paidAt" required defaultValue={new Date().toLocaleDateString('en-CA',{timeZone:'America/Sao_Paulo'})} max={new Date().toLocaleDateString('en-CA',{timeZone:'America/Sao_Paulo'})}/></label><label>Nº do comprovante<input name="reference" minLength={3} maxLength={160} required placeholder="Código da transação"/></label><button className="aw-button" disabled={pending}><Check size={16} aria-hidden="true"/>{pending?'Registrando…':'Confirmar recebimento'}</button></form>;
}
function ContentForm({content,pending,save}:{content:AdminSiteContent;pending:boolean;save:(data:AdminSiteContent)=>Promise<void>}) {
  const [draft,setDraft]=useState(content);
  const fields: [keyof AdminSiteContent,string][]=[['heroEyebrow','Chamada acima do título'],['heroTitle','Título principal'],['heroDescription','Texto de apresentação'],['contactEmail','E-mail público para contato'],['whatsapp','WhatsApp (país + DDD + número)'],['instagramUrl','Link do Instagram'],['productionEmail','E-mail interno de produção']];
  return <div className="aw-panel"><div className="aw-panel-heading"><h2>Textos e contatos</h2></div><form className="aw-form aw-content-form" onSubmit={e=>{e.preventDefault();save(draft)}}>{fields.map(([key,label])=><label key={key}>{label}{key.endsWith('Description')?<textarea rows={3} maxLength={1000} required value={draft[key]} onChange={e=>setDraft({...draft,[key]:e.target.value})}/>:<input maxLength={key==='productionEmail'?254:200} type={key.endsWith('Email')?'email':key==='instagramUrl'?'url':'text'} required={['heroTitle','aboutTitle'].includes(key)} value={draft[key]} onChange={e=>setDraft({...draft,[key]:e.target.value})}/>}</label>)}<div><button className="aw-button" disabled={pending}>{pending?'Salvando…':'Salvar'}</button></div></form></div>;
}
function ProductEditor({product,isNew,error,pending,onClose,onSave}:{product:AdminProduct;isNew:boolean;error:string;pending:boolean;onClose:()=>void;onSave:(product:AdminProduct)=>Promise<void>}) {
  const ref=useRef<HTMLDialogElement>(null);
  const [draft,setDraft]=useState(product);
  // Foto única (bolacha, quadro…): só para acessórios e estojos.
  const single=!usesAlbumLayout(draft)&&draft.singlePhoto===true;
  const [formula,setFormula]=useState(!!product.albumPricing?.length);
  const [price,setPrice]=useState(product.priceCents?String(product.priceCents/100):'');
  const [photos,setPhotos]=useState<string[]>(()=>[...new Set([product.imageUrl,...(product.imageUrls??[])].filter((url):url is string=>!!url))]);
  const [uploading,setUploading]=useState(false);
  const [options,setOptions]=useState(Object.fromEntries(Object.entries(product.options).map(([key,values])=>[key,values.join(', ')])) as Record<keyof Product['options'],string>);
  useEffect(()=>{const dialog=ref.current;if(!dialog)return;dialog.showModal();dialog.focus()},[]);
  return <dialog ref={ref} tabIndex={-1} className="aw-dialog" onCancel={e=>{if(pending||uploading)e.preventDefault();else onClose()}}><div className="aw-dialog-heading"><h2>{isNew?'Novo produto':'Editar produto'}</h2><button className="aw-icon-button" disabled={pending||uploading} onClick={onClose} aria-label="Fechar editor"><X size={22}/></button></div>{error&&<p className="aw-message aw-error" role="alert">{error}</p>}<form className="aw-form" onSubmit={e=>{e.preventDefault();if(uploading)return;const normalized=Object.fromEntries(Object.entries(options).map(([key,text])=>[key,text.split(',').map(item=>item.trim()).filter(Boolean)])) as Product['options'];if((usesAlbumLayout(draft)||single)&&draft.printSizes?.length)normalized.sizes=draft.printSizes.map(size=>size.label);onSave({...draft,singlePhoto:single||undefined,photoShape:single&&draft.photoShape==='round'?'round':undefined,options:normalized,imageUrl:photos[0]??'',imageUrls:photos,homeFan:undefined,homeFanImage:undefined,homeFeatured:undefined,priceCents:!formula&&price?Math.round(Number(price)*100):undefined,albumPricing:formula?draft.albumPricing:undefined})}}>
    <div className="aw-two-columns"><label>Nome<input required maxLength={100} value={draft.name} onChange={e=>setDraft({...draft,name:e.target.value})}/></label><label>Tipo<select value={draft.kind??'album'} onChange={e=>setDraft({...draft,kind:e.target.value as ProductKind})}>{Object.entries(kindNames).map(([key,label])=><option value={key} key={key}>{label}</option>)}</select></label></div>
    <label>Descrição<textarea required maxLength={1000} rows={3} value={draft.description} onChange={e=>setDraft({...draft,description:e.target.value})}/></label>
    <div className="aw-two-columns"><label>Coleção ou categoria<input required maxLength={100} value={draft.category} onChange={e=>setDraft({...draft,category:e.target.value})}/></label><label>Preço fixo por unidade (R$)<input disabled={formula} type="number" min="0.01" max="1000000" step="0.01" placeholder="Em branco = sob consulta" value={price} onChange={e=>setPrice(e.target.value)}/></label></div>
    {usesAlbumLayout(draft)&&<><label className="aw-pricing-toggle"><input type="checkbox" checked={formula} onChange={e=>{setFormula(e.target.checked);if(e.target.checked&&!options.finishes.trim())setOptions({...options,finishes:'Brilho, Fosco'});if(e.target.checked&&!draft.albumPricing?.length)setDraft({...draft,albumPricing:[{size:draft.printSizes?.[0]?.label||draft.options.sizes[0]||'',stock:'500 g',finish:draft.options.finishes[0]||'Brilho',bindingCents:0,sheetCents:0}]})}}/>Preço por encadernado + lâminas</label>{formula&&<AlbumPriceEditor rows={draft.albumPricing||[]} sizes={draft.printSizes?.map(size=>size.label)||draft.options.sizes} finishes={options.finishes.split(',').map(value=>value.trim()).filter(Boolean)} onChange={rows=>setDraft({...draft,albumPricing:rows})}/>}</>}
    <ProductPhotoEditor photos={photos} disabled={pending||uploading} onChange={setPhotos} onBusy={setUploading}/>
    <fieldset><legend>Opções</legend><div className="aw-two-columns">{([['sizes','Formatos'],['sheets','Lâminas'],['covers','Capas / materiais'],['finishes','Acabamentos']] as const).filter(([key])=>key!=='sheets'||usesAlbumLayout(draft)).map(([key,label])=><label key={key}>{label}<input required={usesAlbumLayout(draft)&&key!=='finishes'} disabled={key==='sizes'&&!!draft.printSizes?.length} maxLength={2000} value={key==='sizes'&&draft.printSizes?.length?draft.printSizes.map(size=>size.label).join(', '):options[key]} onChange={e=>setOptions({...options,[key]:e.target.value})}/></label>)}</div></fieldset>
    {(usesAlbumLayout(draft)||single)&&<fieldset><legend>Medidas para impressão</legend><div className={'aw-print-size-head '+(single?'cols-3':'cols-2')}><span>Largura (cm)</span><span>Altura (cm)</span>{single&&<span>Sangria (mm)</span>}</div>{(draft.printSizes??[]).map((size,index)=><div className={'aw-print-size '+(single?'cols-3':'cols-2')} key={index}>{(single?(['widthMm','heightMm','bleedMm'] as const):(['widthMm','heightMm'] as const)).map(key=><input aria-label={`${key==='widthMm'?'Largura em centímetros':key==='heightMm'?'Altura em centímetros':'Sangria em milímetros'} do formato ${index+1}`} key={key} type="number" required min={key==='bleedMm'?0:single?2:10} max={key==='bleedMm'?5:single?100:60} step={key==='bleedMm'?0.5:0.1} value={key==='widthMm'||key==='heightMm'?size[key]/10:size[key]} onChange={e=>{const next={...size,[key]:Number(e.target.value)*(key==='widthMm'||key==='heightMm'?10:1)};next.label=`${next.widthMm/10} × ${next.heightMm/10} cm`;setDraft({...draft,printSizes:draft.printSizes?.map((value,i)=>i===index?next:value)})}}/>)}<button type="button" className="aw-icon-button" aria-label={`Remover formato ${size.label}`} onClick={()=>setDraft({...draft,printSizes:draft.printSizes?.filter((_,i)=>i!==index)})}><X size={15}/></button></div>)}{!(single&&(draft.printSizes?.length??0)>=1)&&<button type="button" className="aw-link" onClick={()=>setDraft({...draft,printSizes:[...(draft.printSizes??[]),single?{label:'10 × 10 cm',widthMm:100,heightMm:100,bleedMm:0,dpi:300}:{label:'20 × 20 cm',widthMm:200,heightMm:200,bleedMm:3,dpi:300}]})}><Plus size={16}/>Adicionar formato</button>}</fieldset>}
    <div className="aw-checkboxes"><label><input type="checkbox" checked={draft.active} onChange={e=>setDraft({...draft,active:e.target.checked})}/>Exibir no catálogo</label><label><input type="checkbox" checked={draft.isDemo===true} onChange={e=>setDraft({...draft,isDemo:e.target.checked})}/>Ilustrativo (sem venda)</label>{!usesAlbumLayout(draft)&&<label><input type="checkbox" checked={draft.personalizable===true||single} disabled={single} onChange={e=>setDraft({...draft,personalizable:e.target.checked})}/>Personalizável</label>}{!usesAlbumLayout(draft)&&<label><input type="checkbox" checked={single} onChange={e=>setDraft(e.target.checked?{...draft,singlePhoto:true,personalizable:true,printSizes:draft.printSizes?.length?draft.printSizes.slice(0,1):[{label:'10 × 10 cm',widthMm:100,heightMm:100,bleedMm:0,dpi:300}]}:{...draft,singlePhoto:undefined,photoShape:undefined,printSizes:undefined})}/>Foto única no diagramador</label>}{single&&<label><input type="checkbox" checked={draft.photoShape==='round'} onChange={e=>setDraft({...draft,photoShape:e.target.checked?'round':undefined})}/>Corte redondo</label>}</div>
    {product.name&&product.id?<ProductSaxCodes productId={product.id} product={draft}/>:<p className="ax-note">Os códigos SAX aparecem aqui depois que o produto for salvo.</p>}
    <div className="aw-dialog-actions"><button type="button" className="aw-button aw-secondary" disabled={pending||uploading} onClick={onClose}>Cancelar</button><button className="aw-button" disabled={pending||uploading}>{pending?'Salvando…':'Salvar produto'}</button></div>
  </form></dialog>;
}
