const test = require('node:test');
const assert = require('node:assert/strict');
const load = require('./load-ts.cjs');
const doc = load('src/lib/customer-document.ts');

const person = {kind:'F',document:'529.982.247-25',name:'Maria da Silva',email:'Maria@Exemplo.com ',phone:'(11) 98765-4321',cep:'01310-100',street:'Avenida Paulista',number:'1000',complement:'',district:'Bela Vista',city:'São Paulo',state:'sp'};

test('CPF: aceita válidos (com ou sem máscara) e recusa dígitos errados e sequências repetidas',()=>{
 assert.equal(doc.isValidCpf('529.982.247-25'),true);
 assert.equal(doc.isValidCpf('52998224725'),true);
 assert.equal(doc.isValidCpf('529.982.247-24'),false);
 assert.equal(doc.isValidCpf('111.111.111-11'),false);
 assert.equal(doc.isValidCpf('1234'),false);
});
test('CNPJ: aceita válidos e recusa dígitos errados e sequências repetidas',()=>{
 assert.equal(doc.isValidCnpj('11.222.333/0001-81'),true);
 assert.equal(doc.isValidCnpj('11444777000161'),true);
 assert.equal(doc.isValidCnpj('11.222.333/0001-80'),false);
 assert.equal(doc.isValidCnpj('00000000000000'),false);
 assert.equal(doc.isValidCnpj('52998224725'),false);
});
test('CNPJ com letras (formato novo da Receita): valida, formata e guarda em maiúsculas',()=>{
 assert.equal(doc.isValidCnpj('12.ABC.345/01DE-35'),true);
 assert.equal(doc.isValidCnpj('12abc34501de35'),true);
 assert.equal(doc.isValidCnpj('12.ABC.345/01DE-34'),false);
 assert.equal(doc.isValidCnpj('12.ABC.345/01DE-3A'),false);
 assert.equal(doc.isValidCnpj('AAAAAAAAAAAAAA'),false);
 assert.equal(doc.formatCnpj('12abc34501de35'),'12.ABC.345/01DE-35');
 assert.equal(doc.formatCnpj('12ab'),'12.AB');
 assert.equal(doc.normalizeProfile({kind:'J',document:'12.abc.345/01de-35'}).document,'12ABC34501DE35');
 assert.equal(doc.normalizeProfile({kind:'F',document:'529.982.247-2a5'}).document,'52998224725');
 assert.deepEqual(doc.validateProfile(doc.normalizeProfile({kind:'J',document:'12.ABC.345/01DE-35'})),{});
});
test('CEP, UF e máscaras',()=>{
 assert.equal(doc.isValidCep('01310-100'),true);assert.equal(doc.isValidCep('0131010'),false);
 assert.equal(doc.isValidUf('sp'),true);assert.equal(doc.isValidUf('XX'),false);assert.equal(doc.UF_LIST.length,27);
 assert.equal(doc.formatCpf('52998224725'),'529.982.247-25');
 assert.equal(doc.formatCnpj('11222333000181'),'11.222.333/0001-81');
 assert.equal(doc.formatCep('01310100'),'01310-100');
});
test('Pessoa jurídica precisa só do CNPJ; telefone é opcional mas, se vier, precisa de DDD',()=>{
 assert.deepEqual(doc.validateProfile(doc.normalizeProfile({kind:'J',document:'11.222.333/0001-81'})),{});
 assert.ok(doc.validateProfile(doc.normalizeProfile({kind:'J',document:'11.222.333/0001-80'})).document);
 assert.ok(doc.validateProfile(doc.normalizeProfile({kind:'J',document:'11222333000181',phone:'1234'})).phone);
});
test('Pessoa física completa é certificável e normaliza documento, CEP, UF e e-mail',()=>{
 const input=doc.normalizeProfile(person);
 assert.equal(input.document,'52998224725');assert.equal(input.cep,'01310100');assert.equal(input.state,'SP');assert.equal(input.email,'maria@exemplo.com');
 assert.deepEqual(doc.validateProfile(input),{});
 assert.equal(doc.isProfileComplete(input),true);
});
test('Pessoa física aponta cada campo que falta',()=>{
 const errors=doc.validateProfile(doc.normalizeProfile({kind:'F',document:'52998224725'}));
 for(const field of ['name','email','phone','cep','street','number','district','city','state'])assert.ok(errors[field],field);
 assert.equal(errors.complement,undefined);assert.equal(errors.document,undefined);
});
test('Entrada desconhecida vira pessoa jurídica vazia, sem campos extras',()=>{
 const input=doc.normalizeProfile({kind:'X',document:12,admin:true});
 assert.equal(input.kind,'J');assert.equal(input.document,'');assert.equal('admin' in input,false);
});
test('Corpo para a API de produção (SAX) segue o formato de POST /cliente',()=>{
 assert.deepEqual(doc.saxClientPayload(doc.normalizeProfile({kind:'J',document:'11.222.333/0001-81'})),{cnpj:'11222333000181',tipo:'J'});
 const pf=doc.saxClientPayload(doc.normalizeProfile(person));
 assert.equal(pf.tipo,'F');assert.equal(pf.cnpj,'52998224725');assert.equal(pf.telefone,'11987654321');assert.equal(pf.estado,'SP');assert.equal(pf.cep,'01310100');
});
