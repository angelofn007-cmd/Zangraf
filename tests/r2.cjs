const test=require('node:test'),assert=require('node:assert/strict');
const env={R2_ACCOUNT_ID:'a'.repeat(32),R2_ACCESS_KEY_ID:'chave',R2_SECRET_ACCESS_KEY:'segredo',R2_BUCKET:'zangraf-arquivos'};

test('R2: aceita o ID da conta sozinho ou o endereço completo e recusa configuração incompleta',async()=>{
 const {r2Config}=await import('../src/lib/r2.mjs');
 const host=env.R2_ACCOUNT_ID+'.r2.cloudflarestorage.com';
 for(const value of [env.R2_ACCOUNT_ID,host,'https://'+host+'/zangraf-arquivos'])assert.equal(r2Config({...env,R2_ACCOUNT_ID:value}).host,host);
 for(const key of Object.keys(env))assert.equal(r2Config({...env,[key]:''}),null);
 assert.equal(r2Config({...env,R2_ACCOUNT_ID:'exemplo.com'}),null);
});

test('R2: assinatura confere com o exemplo oficial da AWS (link temporário S3)',async()=>{
 const {sign}=await import('../src/lib/r2.mjs');
 const result=sign({config:{secretAccessKey:'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY',region:'us-east-1'},method:'GET',path:'/test.txt',date:'20130524T000000Z',payload:'UNSIGNED-PAYLOAD',headers:{host:'examplebucket.s3.amazonaws.com'},
  query:'X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Credential=AKIAIOSFODNN7EXAMPLE%2F20130524%2Fus-east-1%2Fs3%2Faws4_request&X-Amz-Date=20130524T000000Z&X-Amz-Expires=86400&X-Amz-SignedHeaders=host'});
 assert.equal(result.signature,'aeeed9bbccd4d02ee5c0109b86d86835f995330da4c265957d157751f604d404');
});

test('R2: link de envio prende o tamanho e o tipo, não sobrescreve e não revela o segredo',async()=>{
 const {presignUpload}=await import('../src/lib/r2.mjs');
 const before={...process.env};Object.assign(process.env,env);
 try{
  const link=presignUpload('orders/1/2.jpg',{contentType:'image/jpeg',size:10,expiresSeconds:600});
  const url=new URL(link.url);
  assert.equal(url.pathname,'/zangraf-arquivos/orders/1/2.jpg');
  assert.equal(url.searchParams.get('X-Amz-SignedHeaders'),'content-length;content-type;host;if-none-match');
  assert.equal(url.searchParams.get('X-Amz-Expires'),'600');
  assert.deepEqual(link.headers,{'Content-Type':'image/jpeg','If-None-Match':'*'});
  assert.ok(!JSON.stringify(link).includes('segredo'));
  assert.notEqual(link.url,presignUpload('orders/1/2.jpg',{contentType:'image/jpeg',size:11,expiresSeconds:600}).url);
 }finally{for(const key of Object.keys(env)){if(before[key]===undefined)delete process.env[key];else process.env[key]=before[key];}}
});
