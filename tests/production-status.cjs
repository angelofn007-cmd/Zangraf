const test=require('node:test'),assert=require('node:assert/strict'),load=require('./load-ts.cjs');
const s=load('src/lib/production-status.ts');

test('Os seis status da documentação da API, na ordem',()=>{
 assert.deepEqual([...s.PRODUCTION_STATUSES],['RECEBIDO','OS_GERADA','OP_GERADA','FATURADO','ENVIADO','CANCELADO']);
 assert.deepEqual([...s.PRODUCTION_STEPS],['RECEBIDO','OS_GERADA','OP_GERADA','FATURADO','ENVIADO']);
});

test('Texto do webhook vira o código interno (com ou sem acento, maiúsculas)',()=>{
 const casos={'Pedido Recebido':'RECEBIDO','Ordem de Producao Criada':'OS_GERADA','Ordem de Produção Criada':'OS_GERADA','Em Producao':'OP_GERADA','EM PRODUÇÃO':'OP_GERADA',
  'Faturado':'FATURADO','enviado':'ENVIADO','Cancelado':'CANCELADO','OP_GERADA':'OP_GERADA','os_gerada':'OS_GERADA','  Enviado  ':'ENVIADO'};
 for(const [texto,codigo] of Object.entries(casos))assert.equal(s.productionStatusFrom(texto),codigo,texto);
 for(const desconhecido of ['Aguardando peças','',null,42,undefined])assert.equal(s.productionStatusFrom(desconhecido),null);
});

test('Atualização automática só avança; cancelamento sempre vale',()=>{
 assert.equal(s.shouldAdvance(null,'RECEBIDO'),true);
 assert.equal(s.shouldAdvance('OS_GERADA','OP_GERADA'),true);
 assert.equal(s.shouldAdvance('FATURADO','OP_GERADA'),false,'aviso atrasado não faz voltar');
 assert.equal(s.shouldAdvance('ENVIADO','ENVIADO'),false,'mesma situação não repete');
 assert.equal(s.shouldAdvance('OP_GERADA','CANCELADO'),true);
 assert.equal(s.shouldAdvance('CANCELADO','ENVIADO'),false,'cancelado só muda pela equipe');
 assert.equal(s.shouldAdvance('qualquer coisa','OS_GERADA'),true);
});

test('Situação a partir da consulta da OS: com OP está em produção',()=>{
 assert.equal(s.statusFromOs({produtos:[{op:null},{op:''}]}),'OS_GERADA');
 assert.equal(s.statusFromOs({produtos:[{op:null},{op:'OP-55'}]}),'OP_GERADA');
 assert.equal(s.statusFromOs({produtos:[{op:0}]}),'OP_GERADA');
 assert.equal(s.statusFromOs({}),'OS_GERADA');
});

test('Código de rastreio: limpa espaços e reconhece o formato dos Correios',()=>{
 assert.equal(s.trackingCode(' aa 123456789 br '),'AA123456789BR');
 assert.equal(s.trackingCode(''),null);
 assert.equal(s.trackingCode(null),null);
 assert.equal(s.isCorreiosCode('AA123456789BR'),true);
 assert.equal(s.isCorreiosCode('SAX-2024-001'),false);
});

test('Todo status tem texto para o cliente e o texto do webhook',()=>{
 for(const code of s.PRODUCTION_STATUSES){
  assert.ok(s.PRODUCTION_LABELS[code]);assert.ok(s.PRODUCTION_DESCRIPTIONS[code]);
  assert.equal(s.productionStatusFrom(s.PRODUCTION_SITUACAO[code]),code);
 }
});
