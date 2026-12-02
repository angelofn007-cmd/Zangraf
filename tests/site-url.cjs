const test=require('node:test'),assert=require('node:assert/strict'),load=require('./load-ts.cjs');
const {siteUrl,isPublicSite}=load('src/lib/site-url.ts');
test('Só o endereço definitivo aparece no Google',()=>{
 for(const url of ['https://www.zangraf.com.br','https://zangraf.com.br/'])assert.equal(isPublicSite({BETTER_AUTH_URL:url}),true,url);
 for(const url of ['https://novo.zangraf.com.br','http://www.zangraf.com.br','http://127.0.0.1:3000','https://www.zangraf.com.br.golpe.com','',undefined])assert.equal(isPublicSite({BETTER_AUTH_URL:url}),false,String(url));
 assert.equal(siteUrl({BETTER_AUTH_URL:'https://www.zangraf.com.br/'}),'https://www.zangraf.com.br');
 assert.equal(siteUrl({}),null);
});
