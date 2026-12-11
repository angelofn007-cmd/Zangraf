const test=require('node:test'),assert=require('node:assert/strict'),load=require('./load-ts.cjs');
const c=load('src/lib/cielo-rules.ts');
const base={CIELO_MERCHANT_ID:'832ce400-9c97-4fe7-9d4f-0928675e36cd',CIELO_MERCHANT_KEY:'A'.repeat(40),CIELO_SOP_CLIENT_ID:'6631016d-72e6-4db1-a2d2-9cbe61464925',CIELO_SOP_CLIENT_SECRET:'segredo'};

test('Parcelas: até 5× sem juros e parcela mínima de R$ 5,00',()=>{
 assert.deepEqual(c.installmentOptions(100000).map(o=>o.installments),[1,2,3,4,5]);
 assert.equal(c.installmentOptions(100000)[2].installmentCents,33334,'arredonda para cima');
 assert.deepEqual(c.installmentOptions(1200,5,0).map(o=>o.installments),[1,2],'R$ 12 só vai até 2× (R$ 6)');
 assert.deepEqual(c.installmentOptions(9999).map(o=>o.installments),[1],'abaixo de R$ 100 só à vista');
 assert.deepEqual(c.installmentOptions(10000).map(o=>o.installments),[1,2,3,4,5],'a partir de R$ 100 até 5×');
 assert.deepEqual(c.installmentOptions(400,5,0).map(o=>o.installments),[1],'abaixo do mínimo só à vista');
 assert.deepEqual(c.installmentOptions(0),[]);
 assert.deepEqual(c.installmentOptions(100000,3).map(o=>o.installments),[1,2,3]);
});

test('Bandeira e dígito verificador',()=>{
 assert.equal(c.detectBrand('4111 1111 1111 1111'),'Visa');
 assert.equal(c.detectBrand('5555555555554444'),'Master');
 assert.equal(c.detectBrand('2221000000000009'),'Master');
 assert.equal(c.detectBrand('378282246310005'),'Amex');
 assert.equal(c.detectBrand('6362970000457013'),'Elo');
 assert.equal(c.detectBrand('5067000000000000'),'Elo','Elo antes de Aura');
 assert.equal(c.detectBrand('6062825624254001'),'Hipercard');
 assert.equal(c.detectBrand('4111'),null);
 assert.equal(c.luhnValid('4111 1111 1111 1111'),true);
 assert.equal(c.luhnValid('4111111111111112'),false);
});

test('Número do pedido na Cielo: só letras e números, até 25, um por tentativa',()=>{
 const id=c.merchantOrderId('e0d14ec2-1111-2222-3333-444455556666',3);
 assert.match(id,/^[A-Z0-9]{1,25}$/);
 assert.equal(id,'ZE0D14EC21111222200003');
 assert.notEqual(id,c.merchantOrderId('e0d14ec2-1111-2222-3333-444455556666',4));
 assert.equal(c.softDescriptor('Zangraf Álbuns de Fotografia'),'Zangraf Albun');
 assert.equal(c.softDescriptor(''),'ZANGRAF');
});

test('Venda no crédito: parcelada pela loja, captura na hora, sem número do cartão',()=>{
 const body=c.cardSaleBody({merchantOrderId:'Z1',customer:{name:'Ana',document:'529.982.247-25',kind:'F'},amountCents:15000,kind:'credit',installments:3,paymentToken:'tok',brand:'Visa',softDescriptor:'ZANGRAF'});
 assert.deepEqual(body.Customer,{Name:'Ana',Identity:'52998224725',IdentityType:'CPF'});
 assert.equal(body.Payment.Type,'CreditCard');
 assert.equal(body.Payment.Interest,'ByMerchant');
 assert.equal(body.Payment.Capture,true);
 assert.equal(body.Payment.Installments,3);
 assert.deepEqual(body.Payment.CreditCard,{PaymentToken:'tok',Brand:'Visa'});
 assert.ok(!JSON.stringify(body).includes('CardNumber'));
});

test('Venda no débito: 1×, autenticada com o 3DS do navegador',()=>{
 const body=c.cardSaleBody({merchantOrderId:'Z1',customer:{name:'Loja',document:'11.222.333/0001-81',kind:'J'},amountCents:15000,kind:'debit',installments:4,paymentToken:'tok',brand:'Master',softDescriptor:'ZANGRAF',threeDs:{Cavv:'AAA',Xid:'X',Eci:'05',Version:'2',ReferenceId:'ref'}});
 assert.equal(body.Customer.IdentityType,'CNPJ');
 assert.equal(body.Payment.Type,'DebitCard');
 assert.equal(body.Payment.Installments,1);
 assert.equal(body.Payment.Authenticate,true);
 assert.deepEqual(body.Payment.ExternalAuthentication,{Cavv:'AAA',Xid:'X',Eci:'05',Version:'2',ReferenceId:'ref'});
 assert.deepEqual(body.Payment.DebitCard,{PaymentToken:'tok',Brand:'Master'});
});

test('Pix: o da conta (sem provedor) ou o novo (Cielo2), QR Code de 30 minutos',()=>{
 const customer={name:'Ana',document:'52998224725',kind:'F'};
 assert.deepEqual(c.pixSaleBody({merchantOrderId:'Z1',customer,amountCents:9990}).Payment,{Type:'Pix',Amount:9990,QrCode:{Expiration:1800}});
 assert.deepEqual(c.pixSaleBody({merchantOrderId:'Z1',customer,amountCents:9990,provider:'Cielo2'}).Payment,{Type:'Pix',Provider:'Cielo2',Amount:9990,QrCode:{Expiration:1800}});
 assert.equal(c.parseCieloConfig(base).pixProvider,null);
 assert.equal(c.parseCieloConfig({...base,CIELO_PIX_PROVEDOR:'Cielo2'}).pixProvider,'Cielo2');
});

test('Situação da Cielo: só 2 libera o pedido',()=>{
 assert.equal(c.paymentOutcome(2),'paid');
 for(const s of [0,1,12,20,undefined])assert.equal(c.paymentOutcome(s),'pending');
 assert.equal(c.paymentOutcome(3),'denied');
 assert.equal(c.paymentOutcome(13),'denied');
 assert.equal(c.paymentOutcome(10),'cancelled');
 assert.equal(c.paymentOutcome('11'),'cancelled');
 assert.match(c.denialMessage('51'),/limite/);
 assert.match(c.denialMessage('XYZ'),/não foi autorizado/);
 assert.equal(c.paymentLabel('credit',3,'Visa','1111'),'Crédito Visa final 1111 em 3× sem juros (Cielo)');
 assert.equal(c.paymentLabel('pix',1),'Pix (Cielo)');
});

test('Configuração: desligada sem credenciais; sandbox por padrão; 3DS opcional',()=>{
 assert.equal(c.parseCieloConfig({}),null);
 assert.equal(c.parseCieloConfig({...base,CIELO_MERCHANT_ID:'abc'}),null);
 const pixOnly=c.parseCieloConfig({...base,CIELO_SOP_CLIENT_SECRET:''});
 assert.equal(pixOnly.sop,null,'só MerchantId e MerchantKey: liga só o Pix');
 assert.equal(c.parseCieloConfig({...base,CIELO_SOP_CLIENT_ID:'',CIELO_3DS_CLIENT_ID:'dba3a8db-fa54-40e0-8bab-7bfb9b6f2e2e',CIELO_3DS_CLIENT_SECRET:'s',CIELO_3DS_ESTABELECIMENTO:'1006993068',CIELO_3DS_MCC:'7395'}).threeDs,null,'débito precisa do formulário de cartão');
 const cfg=c.parseCieloConfig(base);
 assert.equal(cfg.environment,'sandbox');
 assert.equal(cfg.threeDs,null);
 assert.deepEqual(cfg.sop,{clientId:base.CIELO_SOP_CLIENT_ID,clientSecret:'segredo'});
 assert.equal(cfg.maxInstallments,5);
 assert.equal(cfg.installmentsFromCents,10000);
 assert.equal(cfg.notificationSecret,null,'segredo curto não vale');
 assert.equal(c.parseCieloConfig({...base,CIELO_AMBIENTE:'Producao'}).environment,'production');
 const tds=c.parseCieloConfig({...base,CIELO_3DS_CLIENT_ID:'dba3a8db-fa54-40e0-8bab-7bfb9b6f2e2e',CIELO_3DS_CLIENT_SECRET:'s',CIELO_3DS_ESTABELECIMENTO:'1006993068',CIELO_3DS_MCC:'7395',CIELO_NOTIFICACAO_SEGREDO:'x'.repeat(32)});
 assert.deepEqual(tds.threeDs,{clientId:'dba3a8db-fa54-40e0-8bab-7bfb9b6f2e2e',clientSecret:'s',establishmentCode:'1006993068',mcc:'7395',merchantName:'Zangraf'});
 assert.equal(tds.notificationSecret,'x'.repeat(32));
 assert.match(c.cieloHosts('production').api,/^https:\/\/api\.cielo/);
 assert.match(c.cieloHosts('sandbox').api,/apisandbox/);
});
