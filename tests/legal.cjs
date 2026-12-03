const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const load=require('./load-ts.cjs');
const day=864e5;
function browser(){const m=new Map();global.localStorage={getItem:k=>m.has(k)?m.get(k):null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k)};global.window=new EventTarget();}
const c=load('src/lib/cookie-consent.ts'),none={analytics:false,marketing:false,personalization:false},all={analytics:true,marketing:true,personalization:true};

test('Cookies: sem escolha, aceitar, recusar, só analytics, revogar e recarregar',t=>{
 const oldStorage=global.localStorage,oldWindow=global.window;t.after(()=>{global.localStorage=oldStorage;global.window=oldWindow;});
 browser();let ran=[];
 const arm=()=>{for(const k of c.OPTIONAL_CATEGORIES)c.runWithConsent(k,()=>ran.push(k));};
 arm();assert.deepEqual(ran,[],'sem escolha nada roda');
 c.saveConsent(none);assert.deepEqual(ran,[]);arm();assert.deepEqual(ran,[],'recusar continua valendo depois de recarregar');
 browser();ran=[];arm();c.saveConsent({...none,analytics:true});assert.deepEqual(ran,['analytics']);
 browser();ran=[];arm();c.saveConsent(all);assert.equal(ran.length,3);
 assert.equal(c.saveConsent(none),true,'revogar avisa que precisa recarregar');ran=[];arm();assert.deepEqual(ran,[]);
 assert.equal(c.saveConsent(all),false);
});
test('Cookies: registro estragado ou de outra versão vale como sem escolha',()=>{
 for(const raw of [null,'','{','null','[]',JSON.stringify({...all,version:'velha',at:'x'}),JSON.stringify({...all,analytics:'true',version:c.CONSENT_VERSION,at:'x'})])assert.equal(c.parseConsent(raw),null);
});
test('Nenhum rastreador conhecido no código',()=>{
 const walk=d=>fs.readdirSync(d,{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(path.join(d,e.name)):[path.join(d,e.name)]);
 for(const f of walk('src').filter(f=>/\.tsx?$/.test(f)))assert.doesNotMatch(fs.readFileSync(f,'utf8'),/googletagmanager|google-analytics\.com|fbevents|fbq\(|hotjar|clarity\.ms/,f);
});
test('Carrinho: 15 dias sem alteração; item sem data começa hoje',t=>{
 const old=global.localStorage,oldS=global.sessionStorage,oldW=global.window;t.after(()=>{global.localStorage=old;global.sessionStorage=oldS;global.window=oldW;});
 browser();delete global.sessionStorage;const cart=load('src/lib/cart.ts');
 const product={id:'essencial',kind:'album',name:'E',category:'C',color:'#c7b79b',description:'T',options:{sizes:['Q'],sheets:['15 lâminas'],covers:['L'],finishes:['F']}};
 const item=(id,days)=>({id,productId:'essencial',product,configuration:{size:'Q',sheets:'15 lâminas',cover:'L',finish:'F'},quantity:1,...(days===undefined?{}:{touchedAt:new Date(Date.now()-days*day).toISOString()})});
 localStorage.setItem(cart.CART_KEY,JSON.stringify([item('novo',14.9),item('velho',15.1),item('sem')]));
 assert.deepEqual(cart.readCart().map(i=>i.id),['novo','sem']);assert.ok(cart.readCart()[1].touchedAt);
 const before=cart.readCart();cart.writeCart(before.map(i=>i.id==='sem'?{...i,quantity:2}:i));
 assert.equal(cart.readCart()[0].touchedAt,before[0].touchedAt,'quem não mudou mantém o prazo');
 const {projectExpiresAt}=load('src/lib/layout-projects.ts');const at=Date.parse('2026-01-01T00:00:00Z'),p={id:'p1',updatedAt:new Date(at).toISOString()};
 assert.equal(projectExpiresAt(p),at+5*day);
 cart.writeCart([{...item('x',1),layoutProjectId:'p1'}]);assert.equal(projectExpiresAt(p),at+15*day);
});
test('Aviso vale para álbum, kit e qualquer produto marcado',()=>{
 const {isPersonalizable}=load('src/lib/products.ts');
 for(const k of [undefined,'album','kit'])assert.equal(isPersonalizable({kind:k}),true);
 for(const k of ['case','accessory']){assert.equal(isPersonalizable({kind:k}),false);assert.equal(isPersonalizable({kind:k,personalizable:true}),true);}
});
test('Denúncia: campos obrigatórios e tipo real do arquivo',()=>{
 const r=load('src/lib/ip-reports.ts');
 const ok={name:'Maria',email:'a@b.co',relation:'titular',work:'Minha foto',location:'/albuns',details:'Usaram sem permissão',truth:'on'};
 assert.equal(r.parseReport(k=>ok[k]).name,'Maria');
 for(const k of Object.keys(ok))assert.throws(()=>r.parseReport(x=>x===k?'':ok[x]),k);
 assert.equal(r.evidenceType(Buffer.from('%PDF-1.7')),'application/pdf');assert.equal(r.evidenceType(Buffer.from('<script>')),null);
 assert.equal(r.isReportStatus('toString'),false);assert.equal(r.isReportStatus('resolvida'),true);
});
test('Páginas não declaram certificações',()=>{
 for(const f of ['privacidade','termos','trocas-e-reembolsos','cookies','direitos-autorais'])assert.doesNotMatch(fs.readFileSync(`src/app/${f}/page.tsx`,'utf8'),/SOC ?2|ISO ?27001|PCI|conforme a LGPD|100% segur/i);
});
