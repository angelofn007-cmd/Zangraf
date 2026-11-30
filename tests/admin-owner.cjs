const test=require('node:test'),assert=require('node:assert/strict'),load=require('./load-ts.cjs'),fs=require('node:fs');
const {isOwnerEmail,OWNER_EMAIL}=load('src/lib/server/admin-owner.ts');
const {sameEmail}=load('src/lib/admin-owner.ts');
test('Só o administrador principal é reconhecido como dono',()=>{
 assert.equal(OWNER_EMAIL,'angelofn007@gmail.com');
 assert.equal(isOwnerEmail('angelofn007@gmail.com'),true);
 assert.equal(isOwnerEmail('  Angelofn007@Gmail.com '),true); // ignora espaços e maiúsculas
 assert.equal(isOwnerEmail('outro@gmail.com'),false);
 assert.equal(isOwnerEmail(''),false);
 assert.equal(isOwnerEmail(undefined),false);
});
test('A comparação do navegador não traz nenhum e-mail embutido',()=>{
 assert.equal(sameEmail('',''),false);
 assert.equal(sameEmail('A@b.c ','a@B.c'),true);
 assert.doesNotMatch(fs.readFileSync('src/lib/admin-owner.ts','utf8'),/@gmail\.com/);
 assert.doesNotMatch(fs.readFileSync('src/components/admin.tsx','utf8'),/admin-owner|@gmail\.com/);
 assert.match(fs.readFileSync('src/lib/server/admin-owner.ts','utf8'),/^import 'server-only';/);
});
