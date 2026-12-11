/**
 * Regras do pagamento pela Cielo (API E-commerce 3.0), puras: sem rede nem banco, testáveis.
 *
 * Decisões da Zangraf (2026-12-10): tudo dentro do site; cartão de crédito em até 5× sem juros,
 * cartão de débito (autenticação 3DS do banco, obrigatória) e Pix. O número do cartão nunca chega ao
 * servidor: o navegador manda direto para a Cielo (Silent Order Post) e o site recebe só um PaymentToken.
 */
export type CieloKind = 'credit' | 'debit' | 'pix';
export type CieloEnvironment = 'sandbox' | 'production';

/** Parcelamento: até 5× sem juros (a Zangraf absorve; "ByMerchant" na Cielo), parcela mínima de R$ 5,00 (regra da Cielo). */
export const MAX_INSTALLMENTS = 5;
export const MIN_INSTALLMENT_CENTS = 500;
/** Parcelado só a partir deste total (R$ 100,00); abaixo, o crédito é à vista. */
export const INSTALLMENTS_FROM_CENTS = 10000;

/** Opções de parcelamento para um valor: 1× até 5×, sem parcela menor que R$ 5,00; abaixo de `fromCents`, só à vista. */
export function installmentOptions(totalCents: number, max = MAX_INSTALLMENTS, fromCents = INSTALLMENTS_FROM_CENTS): {installments: number; installmentCents: number}[] {
  if (!Number.isSafeInteger(totalCents) || totalCents <= 0) return [];
  const options = [];
  const limit = totalCents < fromCents ? 1 : Math.max(1, Math.min(12, max));
  for (let n = 1; n <= limit; n++) {
    if (n > 1 && Math.floor(totalCents / n) < MIN_INSTALLMENT_CENTS) break;
    options.push({installments: n, installmentCents: Math.ceil(totalCents / n)});
  }
  return options;
}

export type CardBrand = 'Visa' | 'Master' | 'Elo' | 'Amex' | 'Hipercard' | 'Diners' | 'Discover' | 'JCB' | 'Aura';
/** Bandeiras aceitas: crédito (parcelado pela loja: Visa, Master, Amex, Elo, Aura) e débito (Visa, Master, Elo). */
export const CREDIT_BRANDS: readonly CardBrand[] = ['Visa', 'Master', 'Elo', 'Amex', 'Aura'];
export const DEBIT_BRANDS: readonly CardBrand[] = ['Visa', 'Master', 'Elo'];

// Faixas de BIN da Elo (as mais usadas), que se misturam com Visa e Master: conferidas antes delas.
const ELO = /^(4011(78|79)|43(1274|8935)|45(1416|7393|763(1|2))|50(4175|6699|67[0-7][0-9]|9[0-9]{3})|627780|63(6297|6368)|650(0(3[1-3]|[4-9][0-9])|4(0[5-9]|[1-3][0-9]|8[5-9]|9[0-9])|5([0-2][0-9]|3[0-8]|4[1-9]|[5-8][0-9]|9[0-8])|7(0[0-9]|1[0-8]|2[0-7])|9(0[1-9]|[1-6][0-9]|7[0-8]))|6516(5[2-9]|[6-7][0-9])|6550([0-5][0-9]))/;

/** Bandeira pelo número do cartão (no navegador, antes de tokenizar). null = desconhecida. */
export function detectBrand(cardNumber: string): CardBrand | null {
  const n = cardNumber.replace(/\D/g, '');
  if (n.length < 6) return null;
  if (ELO.test(n)) return 'Elo';
  if (/^(606282|3841)/.test(n)) return 'Hipercard';
  if (/^50/.test(n)) return 'Aura';
  if (/^3[47]/.test(n)) return 'Amex';
  if (/^3(0[0-5]|[68])/.test(n)) return 'Diners';
  if (/^35(2[89]|[3-8])/.test(n)) return 'JCB';
  if (/^(6011|65|64[4-9])/.test(n)) return 'Discover';
  if (/^4/.test(n)) return 'Visa';
  if (/^(5[1-5]|2(2[2-9]|[3-6]|7[01]|720))/.test(n)) return 'Master';
  return null;
}

/** Confere o dígito verificador (Luhn) do cartão. */
export function luhnValid(cardNumber: string): boolean {
  const n = cardNumber.replace(/\D/g, '');
  if (n.length < 13 || n.length > 19) return false;
  let sum = 0;
  for (let i = 0; i < n.length; i++) {
    let d = Number(n[n.length - 1 - i]);
    if (i % 2) { d *= 2; if (d > 9) d -= 9; }
    sum += d;
  }
  return sum % 10 === 0;
}

/**
 * Número do pedido para a Cielo (MerchantOrderId): só letras e números, no máximo 25 (Pix novo) e único
 * por tentativa, para cada cobrança aparecer separada no extrato da Cielo.
 */
export function merchantOrderId(orderId: string, attempt: number): string {
  return 'Z' + orderId.replace(/[^0-9a-f]/gi, '').slice(0, 16).toUpperCase() + String(Math.max(0, attempt) % 100000).padStart(5, '0');
}

/** Nome na fatura do cartão: até 13 letras e números, sem acento. */
export function softDescriptor(value: string | undefined): string {
  const text = (value || 'ZANGRAF').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9 ]/g, '').trim().slice(0, 13);
  return text || 'ZANGRAF';
}

export type CieloCustomer = {name: string; document: string; kind: 'F' | 'J'; email?: string | null};
const customerBody = (c: CieloCustomer) => ({
  Name: c.name.trim().slice(0, 255),
  Identity: c.document.replace(/\D/g, ''),
  IdentityType: c.kind === 'J' ? 'CNPJ' : 'CPF',
  ...(c.email ? {Email: c.email.slice(0, 255)} : {}),
});

/** Resultado da autenticação 3DS no navegador (onSuccess, onFailure ou onUnenrolled do script da Cielo). */
export type ThreeDsResult = {Cavv?: string; Xid?: string; Eci?: string; Version?: string; ReferenceId?: string};

export type CardSaleInput = {
  merchantOrderId: string; customer: CieloCustomer; amountCents: number; kind: 'credit' | 'debit';
  installments: number; paymentToken: string; brand: CardBrand; softDescriptor: string; threeDs?: ThreeDsResult | null;
};

/** Corpo do POST /1/sales para cartão (crédito à vista ou parcelado pela loja, ou débito com 3DS). */
export function cardSaleBody(input: CardSaleInput) {
  const card = {PaymentToken: input.paymentToken, Brand: input.brand};
  const auth = input.threeDs ? {
    Authenticate: true,
    ExternalAuthentication: {
      ...(input.threeDs.Cavv ? {Cavv: input.threeDs.Cavv} : {}),
      ...(input.threeDs.Xid ? {Xid: input.threeDs.Xid} : {}),
      ...(input.threeDs.Eci ? {Eci: input.threeDs.Eci} : {}),
      ...(input.threeDs.Version ? {Version: input.threeDs.Version} : {}),
      ...(input.threeDs.ReferenceId ? {ReferenceId: input.threeDs.ReferenceId} : {}),
    },
  } : {};
  const payment = input.kind === 'credit'
    ? {Type: 'CreditCard', Amount: input.amountCents, Installments: input.installments, Interest: 'ByMerchant', Capture: true, SoftDescriptor: input.softDescriptor, ...auth, CreditCard: card}
    : {Type: 'DebitCard', Amount: input.amountCents, Installments: 1, Capture: true, SoftDescriptor: input.softDescriptor, Authenticate: true, ...auth, DebitCard: card};
  return {MerchantOrderId: input.merchantOrderId, Customer: customerBody(input.customer), Payment: payment};
}

/** Validade do QR Code do Pix: 30 minutos (máximo da Cielo: 24 h). */
export const PIX_EXPIRATION_SECONDS = 30 * 60;

/**
 * Corpo do POST /1/sales para Pix. Sem provedor: o Pix que a conta já tem (o da Zangraf, testado em 11/12/2026).
 * Contas liberadas no Pix novo da Cielo usam o provedor "Cielo2" (CIELO_PIX_PROVEDOR=Cielo2).
 */
export function pixSaleBody(input: {merchantOrderId: string; customer: CieloCustomer; amountCents: number; provider?: string | null}) {
  return {
    MerchantOrderId: input.merchantOrderId,
    Customer: customerBody(input.customer),
    Payment: {Type: 'Pix', ...(input.provider ? {Provider: input.provider} : {}), Amount: input.amountCents, QrCode: {Expiration: PIX_EXPIRATION_SECONDS}},
  };
}

/**
 * O que a situação da Cielo significa para o pedido. Só "paid" libera o pedido.
 * 2 = pago (crédito capturado, débito, Pix recebido); 1 = autorizado sem captura (não usamos: Capture é sempre true);
 * 0/12/20 = esperando; 3 = negado; 10/11 = cancelado ou estornado; 13 = abortado.
 */
export type CieloOutcome = 'paid' | 'pending' | 'denied' | 'cancelled';
export function paymentOutcome(status: unknown): CieloOutcome {
  const s = Number(status);
  if (s === 2) return 'paid';
  if (s === 3 || s === 13) return 'denied';
  if (s === 10 || s === 11) return 'cancelled';
  return 'pending';
}

/** Mensagem para o cliente quando o cartão é recusado (códigos ABECS mais comuns). */
export function denialMessage(returnCode: unknown): string {
  const code = String(returnCode ?? '').trim();
  const messages: Record<string, string> = {
    '05': 'O banco não autorizou o pagamento. Confira os dados ou use outro cartão.',
    '51': 'Saldo ou limite insuficiente. Tente outro cartão ou o Pix.',
    '54': 'O cartão está vencido. Use outro cartão.',
    '57': 'Este cartão não aceita este tipo de compra. Use outro cartão ou o Pix.',
    '70': 'O banco não autorizou o pagamento. Use outro cartão ou o Pix.',
    '77': 'Este cartão foi cancelado pelo banco. Use outro cartão.',
    '78': 'O cartão ainda está bloqueado. Desbloqueie no aplicativo do banco ou use outro cartão.',
    '82': 'Cartão inválido. Confira os dados ou use outro cartão.',
    '91': 'O banco do cartão não respondeu. Tente de novo em alguns minutos.',
    '96': 'O banco do cartão não respondeu. Tente de novo em alguns minutos.',
    '99': 'O pagamento demorou para responder. Tente de novo em alguns minutos.',
    'GA': 'O pagamento foi recusado pela análise de segurança. Use outro cartão ou o Pix.',
    'N7': 'O código de segurança (CVV) não confere. Confira e tente de novo.',
  };
  return messages[code] ?? 'O pagamento não foi autorizado. Confira os dados ou use outro cartão ou o Pix.';
}

/** Rótulo curto do pagamento para recebimentos e histórico. */
export function paymentLabel(kind: CieloKind, installments: number, brand?: string | null, last4?: string | null): string {
  if (kind === 'pix') return 'Pix (Cielo)';
  const card = [brand, last4 ? `final ${last4}` : ''].filter(Boolean).join(' ');
  if (kind === 'debit') return `Débito${card ? ' ' + card : ''} (Cielo)`;
  return `Crédito${card ? ' ' + card : ''} em ${installments}× sem juros (Cielo)`;
}

export type CieloConfig = {
  environment: CieloEnvironment; merchantId: string; merchantKey: string;
  /** Formulário seguro do cartão (Silent Order Post). null = só Pix. */
  sop: {clientId: string; clientSecret: string} | null;
  threeDs: {clientId: string; clientSecret: string; establishmentCode: string; merchantName: string; mcc: string} | null;
  softDescriptor: string; maxInstallments: number; installmentsFromCents: number; notificationSecret: string | null;
  /** Provedor do Pix na Cielo: null = o da conta; 'Cielo2' = Pix novo. */
  pixProvider: string | null;
};

const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/**
 * Configuração pelas variáveis de ambiente. Sem o MerchantId e a MerchantKey, o pagamento online fica desligado
 * (null) e o site segue com o pagamento combinado pela equipe. Só com os dois, liga o Pix; o cartão precisa também
 * das chaves do Silent Order Post, e o débito das do 3DS.
 */
export function parseCieloConfig(env: Record<string, string | undefined>): CieloConfig | null {
  const merchantId = env.CIELO_MERCHANT_ID?.trim() ?? '';
  const merchantKey = env.CIELO_MERCHANT_KEY?.trim() ?? '';
  const sopId = env.CIELO_SOP_CLIENT_ID?.trim() ?? '', sopSecret = env.CIELO_SOP_CLIENT_SECRET?.trim() ?? '';
  if (!GUID.test(merchantId) || merchantKey.length < 20) return null;
  const sop = GUID.test(sopId) && sopSecret ? {clientId: sopId, clientSecret: sopSecret} : null;
  const rawEnv = (env.CIELO_AMBIENTE ?? 'sandbox').trim().toLowerCase();
  const environment: CieloEnvironment = rawEnv === 'producao' || rawEnv === 'produção' || rawEnv === 'production' ? 'production' : 'sandbox';
  const tdsId = env.CIELO_3DS_CLIENT_ID?.trim() ?? '', tdsSecret = env.CIELO_3DS_CLIENT_SECRET?.trim() ?? '';
  const establishmentCode = (env.CIELO_3DS_ESTABELECIMENTO ?? '').replace(/\D/g, '');
  const mcc = (env.CIELO_3DS_MCC ?? '').replace(/\D/g, '');
  const threeDs = sop && GUID.test(tdsId) && tdsSecret && establishmentCode.length === 10 && mcc.length === 4
    ? {clientId: tdsId, clientSecret: tdsSecret, establishmentCode, mcc, merchantName: (env.CIELO_3DS_NOME_LOJA || 'Zangraf').trim().slice(0, 25)}
    : null;
  const max = Number.parseInt(env.CIELO_PARCELAS_MAX ?? '', 10);
  const from = Number((env.CIELO_PARCELAS_A_PARTIR ?? '').trim().replace(',', '.'));
  const secret = env.CIELO_NOTIFICACAO_SEGREDO?.trim() ?? '';
  return {
    environment, merchantId, merchantKey, sop, threeDs,
    softDescriptor: softDescriptor(env.CIELO_NOME_FATURA),
    maxInstallments: Number.isInteger(max) && max >= 1 && max <= 12 ? max : MAX_INSTALLMENTS,
    installmentsFromCents: env.CIELO_PARCELAS_A_PARTIR?.trim() && Number.isFinite(from) && from >= 0 && from <= 100000 ? Math.round(from * 100) : INSTALLMENTS_FROM_CENTS,
    notificationSecret: secret.length >= 16 ? secret : null,
    pixProvider: /^[A-Za-z0-9]{1,20}$/.test(env.CIELO_PIX_PROVEDOR?.trim() ?? '') ? env.CIELO_PIX_PROVEDOR!.trim() : null,
  };
}

/** Endereços da Cielo por ambiente. */
export function cieloHosts(environment: CieloEnvironment) {
  const sandbox = environment === 'sandbox';
  return {
    api: sandbox ? 'https://apisandbox.cieloecommerce.cielo.com.br' : 'https://api.cieloecommerce.cielo.com.br',
    query: sandbox ? 'https://apiquerysandbox.cieloecommerce.cielo.com.br' : 'https://apiquery.cieloecommerce.cielo.com.br',
    oauth: sandbox ? 'https://authsandbox.braspag.com.br/oauth2/token' : 'https://auth.braspag.com.br/oauth2/token',
    sopToken: sandbox ? 'https://transactionsandbox.pagador.com.br/post/api/public/v2/accesstoken' : 'https://transaction.pagador.com.br/post/api/public/v2/accesstoken',
    sopScript: sandbox ? 'https://transactionsandbox.pagador.com.br/post/Scripts/silentorderpost-1.0.min.js' : 'https://transaction.pagador.com.br/post/Scripts/silentorderpost-1.0.min.js',
    mpiToken: sandbox ? 'https://mpisandbox.braspag.com.br/v2/auth/token' : 'https://mpi.braspag.com.br/v2/auth/token',
    mpiScript: sandbox ? 'https://mpisandbox.braspag.com.br/Scripts/BP.Mpi.3ds21.min.js' : 'https://mpi.braspag.com.br/Scripts/BP.Mpi.3ds21.min.js',
  };
}
