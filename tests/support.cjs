const test=require('node:test'),assert=require('node:assert/strict'),load=require('./load-ts.cjs');
const {formatWhatsapp,whatsappLink,supportMailto,hasSupport,RECOVERY_MESSAGE}=load('src/lib/support.ts');
test('WhatsApp brasileiro aparece formatado; outros números, como foram cadastrados',()=>{
 assert.equal(formatWhatsapp('5544999998888'),'+55 (44) 99999-8888');
 assert.equal(formatWhatsapp('554432221111'),'+55 (44) 3222-1111');
 assert.equal(formatWhatsapp('14155550100'),'+14155550100');
});
test('Links de suporte já levam a mensagem de recuperação',()=>{
 assert.equal(whatsappLink('5544999998888'),'https://wa.me/5544999998888?text='+encodeURIComponent(RECOVERY_MESSAGE));
 assert.match(supportMailto('contato@zangraf.com.br'),/^mailto:contato@zangraf\.com\.br\?subject=Recuperar%20acesso/);
});
test('Sem nenhum canal cadastrado, a tela sabe que não há suporte para mostrar',()=>{
 assert.equal(hasSupport({email:'',whatsapp:'',instagramUrl:''}),false);
 assert.equal(hasSupport({email:'a@b.co',whatsapp:'',instagramUrl:''}),true);
});
