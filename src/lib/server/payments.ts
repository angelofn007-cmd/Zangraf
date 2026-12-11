import 'server-only';
import {after} from 'next/server';
import {
  cardSaleBody, CREDIT_BRANDS, DEBIT_BRANDS, denialMessage, installmentOptions, merchantOrderId, paymentLabel, paymentOutcome,
  pixSaleBody, PIX_EXPIRATION_SECONDS, cieloHosts, type CardBrand, type CieloConfig, type CieloCustomer, type CieloKind,
  type CieloOutcome, type ThreeDsResult,
} from '@/lib/cielo-rules';
import {AdminError} from './admin-access';
import {CieloError, createSale, getCieloConfig, paymentIdsByOrder, querySale, sopAccessToken, threeDsAccessToken, type CieloPayment} from './cielo';
import {getProfile} from './customer-profile';
import {getDatabase} from './db';
import {hitLimit, limitKey} from './rate-limit';
import {deliverWhenPaid, orderBalance, recordReceipt} from './receipts';
import {producaoConfigured} from './producao/client';
import {deliverOrder} from './producao/delivery';
import {autoDeliveryEnabled} from './producao/ftp-config';

type Row = {
  id: string; order_id: string; payment_id: string | null; merchant_order_id: string; kind: CieloKind; amount_cents: number;
  installments: number; brand: string | null; last4: string | null; status: number | null; return_code: string | null;
  return_message: string | null; pix_code: string | null; pix_image: string | null; pix_expires_at: Date | string | null;
  receipt_id: string | null; created_at: Date | string; updated_at: Date | string;
};

export type PixView = {id: string; code: string; image: string | null; expiresAt: string; amountCents: number};
export type PaymentState = {
  orderStatus: string; totalCents: number; receivedCents: number; balanceCents: number; paid: boolean;
  pix: PixView | null;
  last: {kind: CieloKind; outcome: CieloOutcome; message: string | null; label: string} | null;
};

const unavailable = () => new AdminError('O pagamento online ainda não está disponível. Fale com a equipe pelo WhatsApp para pagar.', 503);
const iso = (value: Date | string | null) => value === null ? '' : value instanceof Date ? value.toISOString() : new Date(value).toISOString();
const PAID_STATUSES = ['paid', 'production', 'shipped'];

function requireConfig(): CieloConfig {
  const cfg = getCieloConfig();
  if (!cfg) throw unavailable();
  return cfg;
}

/** Pedido do cliente com o saldo; só "aguardando pagamento" aceita cobrança nova. */
async function loadOrder(userId: string, orderId: string) {
  if (!/^[0-9a-f-]{36}$/i.test(orderId)) throw new AdminError('Pedido inválido.', 400);
  const db = getDatabase();
  const order = await db.query('SELECT status,total_cents FROM zangraf_orders WHERE id=$1 AND user_id=$2', [orderId, userId]);
  if (!order.rowCount) throw new AdminError('Pedido não encontrado.', 404);
  const status = String(order.rows[0].status);
  const totalCents = order.rows[0].total_cents === null ? 0 : Number(order.rows[0].total_cents);
  const receivedCents = await orderBalance(db, orderId);
  return {status, totalCents, receivedCents, balanceCents: Math.max(0, totalCents - receivedCents)};
}

function assertPayable(order: Awaited<ReturnType<typeof loadOrder>>) {
  if (PAID_STATUSES.includes(order.status) || (order.status === 'awaiting_payment' && order.totalCents > 0 && order.balanceCents === 0)) throw new AdminError('Este pedido já está pago.', 409);
  if (order.status === 'draft') throw new AdminError('Termine de enviar os arquivos do pedido antes de pagar.', 409);
  if (order.status !== 'awaiting_payment' || order.totalCents <= 0) throw new AdminError('Este pedido não pode ser pago agora. Fale com a equipe.', 409);
}

async function customerOf(userId: string): Promise<CieloCustomer & {profile: NonNullable<Awaited<ReturnType<typeof getProfile>>>}> {
  const profile = await getProfile(userId);
  const digits = profile?.document.replace(/\D/g, '') ?? '';
  if (!profile || !profile.name || (digits.length !== 11 && digits.length !== 14)) throw new AdminError('Complete seus dados (nome e CPF ou CNPJ) em Minha conta antes de pagar.', 409);
  return {name: profile.name, document: digits, kind: profile.kind, email: profile.email || null, profile};
}

async function limit(kind: string, userId: string, max: number, windowSeconds: number) {
  if (await hitLimit(limitKey(kind, userId), windowSeconds) > max) throw new AdminError('Muitas tentativas seguidas. Espere alguns minutos ou fale com a equipe.', 429);
}

/** Cria a tentativa (com o pedido travado) e devolve a linha. Impede duas cobranças de cartão ao mesmo tempo. */
async function createAttempt(input: {orderId: string; userId: string; kind: CieloKind; amountCents: number; installments: number; brand: string | null; last4: string | null}) {
  const client = await getDatabase().connect();
  try {
    await client.query('BEGIN');
    const order = await client.query('SELECT status,total_cents FROM zangraf_orders WHERE id=$1 AND user_id=$2 FOR UPDATE', [input.orderId, input.userId]);
    if (!order.rowCount || order.rows[0].status !== 'awaiting_payment') throw new AdminError('Este pedido não pode ser pago agora.', 409);
    const balance = Number(order.rows[0].total_cents) - await orderBalance(client, input.orderId);
    if (balance !== input.amountCents) throw new AdminError('O valor do pedido mudou. Recarregue a página.', 409);
    const busy = await client.query("SELECT id FROM zangraf_cielo_payments WHERE order_id=$1 AND kind<>'pix' AND status IS NULL AND created_at>now(3)-INTERVAL 2 MINUTE", [input.orderId]);
    if (busy.rowCount) throw new AdminError('Já existe um pagamento em andamento. Aguarde a resposta do banco.', 409);
    const count = await client.query('SELECT count(*) AS n FROM zangraf_cielo_payments WHERE order_id=$1', [input.orderId]);
    const id = crypto.randomUUID();
    const merchant = merchantOrderId(input.orderId, Number(count.rows[0].n) + 1);
    await client.query('INSERT INTO zangraf_cielo_payments(id,order_id,user_id,merchant_order_id,kind,amount_cents,installments,brand,last4) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)',
      [id, input.orderId, input.userId, merchant, input.kind, input.amountCents, input.installments, input.brand, input.last4]);
    await client.query('COMMIT');
    return {id, merchantOrderId: merchant};
  } catch (error) { await client.query('ROLLBACK'); throw error; } finally { client.release(); }
}

async function getRow(id: string): Promise<Row | null> {
  const result = await getDatabase().query<Row>('SELECT * FROM zangraf_cielo_payments WHERE id=$1', [id]);
  return result.rows[0] ?? null;
}

/** Guarda a resposta da Cielo na tentativa. */
async function applyPayment(row: Row, payment: CieloPayment | undefined): Promise<CieloOutcome> {
  if (!payment) return 'pending';
  const card = payment.CreditCard ?? payment.DebitCard;
  const last4 = card?.CardNumber?.replace(/\D/g, '').slice(-4) || row.last4;
  const eci = payment.ExternalAuthentication?.Eci ?? payment.Authentication?.Eci ?? null;
  const status = Number.isInteger(payment.Status) ? payment.Status! : null;
  await getDatabase().query(`UPDATE zangraf_cielo_payments SET payment_id=COALESCE(payment_id,$2),status=$3,return_code=$4,return_message=$5,
    eci=COALESCE($6,eci),last4=$7,brand=COALESCE(brand,$8),updated_at=now(3) WHERE id=$1`, [
    row.id, payment.PaymentId ?? null, status, payment.ReturnCode?.slice(0, 10) ?? null, payment.ReturnMessage?.slice(0, 255) ?? null,
    eci ? String(eci).slice(0, 4) : null, last4?.length === 4 ? last4 : null, card?.Brand?.slice(0, 20) ?? null,
  ]);
  return status === null ? 'pending' : paymentOutcome(status);
}

/**
 * Pagamento confirmado pela Cielo: grava o recebimento (uma vez só, referência "cielo:<PaymentId>") e,
 * se completou o pedido, envia à produção. Se o pedido já estava quitado (por exemplo, pagou no cartão e
 * também no Pix), não grava em dobro: avisa a equipe no registro do painel para estornar.
 */
async function settle(rowId: string, {inline = false} = {}) {
  let becamePaid = false, orderId = '';
  const client = await getDatabase().connect();
  try {
    await client.query('BEGIN');
    const found = await client.query<Row>('SELECT * FROM zangraf_cielo_payments WHERE id=$1 FOR UPDATE', [rowId]);
    const row = found.rows[0];
    if (!row || row.receipt_id || !row.payment_id || paymentOutcome(row.status) !== 'paid') { await client.query('COMMIT'); return; }
    orderId = row.order_id;
    const amount = Number(row.amount_cents);
    try {
      await client.query('SAVEPOINT recebimento');
      const result = await recordReceipt(client, {
        orderId: row.order_id, amountCents: amount, method: row.kind === 'pix' ? 'pix' : 'card', reference: `cielo:${row.payment_id}`,
        paidAt: new Date(), recordedBy: null, source: 'pagamento',
        detail: `Recebido ${(amount / 100).toLocaleString('pt-BR', {style: 'currency', currency: 'BRL'})}: ${paymentLabel(row.kind, row.installments, row.brand, row.last4)}`,
      });
      becamePaid = result.becamePaid;
      await client.query('UPDATE zangraf_cielo_payments SET receipt_id=$2,updated_at=now(3) WHERE id=$1', [row.id, result.receiptId]);
    } catch (error) {
      if (!(error instanceof AdminError)) throw error;
      await client.query('ROLLBACK TO SAVEPOINT recebimento');
      await client.query("UPDATE zangraf_cielo_payments SET return_message=$2,updated_at=now(3) WHERE id=$1", [row.id, `Não lançado: ${error.message}`.slice(0, 255)]);
      await client.query("INSERT INTO zangraf_admin_audit(user_id,action,target_id) VALUES(NULL,'cielo-pago-sem-saldo',$1)", [`${row.order_id} ${row.payment_id}`]);
      console.error(`Cielo: pagamento ${row.payment_id} do pedido ${row.order_id} confirmado, mas não lançado (${error.message}). Conferir e estornar.`);
    }
    await client.query('COMMIT');
  } catch (error) { await client.query('ROLLBACK'); throw error; } finally { client.release(); }
  if (!becamePaid) return;
  if (!inline) deliverWhenPaid(orderId, true);
  else if (autoDeliveryEnabled(process.env) && producaoConfigured()) await deliverOrder(orderId).catch(() => undefined);
}

/** Consulta a Cielo para uma tentativa ainda sem resposta final e grava o resultado. */
async function refreshRow(cfg: CieloConfig, row: Row, {inline = false} = {}) {
  let paymentId = row.payment_id;
  const age = Date.now() - new Date(row.created_at).getTime();
  if (!paymentId) {
    // A venda não respondeu a tempo: procura pelo número do pedido na Cielo.
    if (age < 10_000) return;
    paymentId = (await paymentIdsByOrder(cfg, row.merchant_order_id))[0] ?? null;
    if (!paymentId) {
      if (age > 5 * 60_000) await getDatabase().query("UPDATE zangraf_cielo_payments SET status=0,return_message='Sem resposta da Cielo',updated_at=now(3) WHERE id=$1 AND payment_id IS NULL", [row.id]);
      return;
    }
  }
  const sale = await querySale(cfg, paymentId);
  const outcome = await applyPayment(row, {...sale.Payment, PaymentId: paymentId});
  if (outcome === 'paid') await settle(row.id, {inline});
}

/** Atualiza as tentativas em aberto do pedido (no máximo uma consulta à Cielo a cada 4 segundos por tentativa). */
async function refreshOrder(cfg: CieloConfig, orderId: string) {
  const open = await getDatabase().query<Row>(`SELECT * FROM zangraf_cielo_payments WHERE order_id=$1 AND receipt_id IS NULL
    AND (status IS NULL OR status IN (1,2,12,20)) AND (return_message IS NULL OR return_message NOT LIKE 'Não lançado%') AND created_at>now(3)-INTERVAL 2 DAY AND updated_at<now(3)-INTERVAL 4 SECOND
    ORDER BY created_at DESC LIMIT 5`, [orderId]);
  for (const row of open.rows) {
    if (row.kind === 'pix' && row.status === 12 && row.pix_expires_at && new Date(row.pix_expires_at).getTime() < Date.now() - 60 * 60_000) continue;
    await getDatabase().query('UPDATE zangraf_cielo_payments SET updated_at=now(3) WHERE id=$1', [row.id]);
    await refreshRow(cfg, row).catch(error => console.error('Cielo: consulta falhou:', (error as Error).message));
  }
}

/** Situação do pagamento para a página do cliente (e para a consulta periódica do Pix). */
export async function paymentState(userId: string, orderId: string): Promise<PaymentState> {
  const cfg = getCieloConfig();
  await loadOrder(userId, orderId);
  if (cfg) await refreshOrder(cfg, orderId);
  const order = await loadOrder(userId, orderId);
  const db = getDatabase();
  const pixRow = (await db.query<Row>(`SELECT * FROM zangraf_cielo_payments WHERE order_id=$1 AND kind='pix' AND status=12 AND receipt_id IS NULL
    AND pix_expires_at>now(3) ORDER BY created_at DESC LIMIT 1`, [orderId])).rows[0];
  const lastRow = (await db.query<Row>('SELECT * FROM zangraf_cielo_payments WHERE order_id=$1 ORDER BY created_at DESC LIMIT 1', [orderId])).rows[0];
  const paid = PAID_STATUSES.includes(order.status) || (order.totalCents > 0 && order.balanceCents === 0);
  return {
    orderStatus: order.status, totalCents: order.totalCents, receivedCents: order.receivedCents, balanceCents: order.balanceCents, paid,
    pix: pixRow && !paid && Number(pixRow.amount_cents) === order.balanceCents ? pixView(pixRow) : null,
    last: lastRow ? lastView(lastRow) : null,
  };
}

const pixView = (row: Row): PixView => ({id: row.id, code: row.pix_code ?? '', image: row.pix_image, expiresAt: iso(row.pix_expires_at), amountCents: Number(row.amount_cents)});
function lastView(row: Row): PaymentState['last'] {
  const label = paymentLabel(row.kind, row.installments, row.brand, row.last4);
  // 0 = a venda não terminou (erro na Cielo ou sem resposta): nada foi cobrado.
  if (row.status === 0) return {kind: row.kind, outcome: 'denied', label, message: row.return_code ? denialMessage(row.return_code) : 'Não foi possível concluir o pagamento. Nenhum valor foi cobrado; tente de novo.'};
  const outcome: CieloOutcome = row.status === null ? 'pending' : paymentOutcome(row.status);
  return {kind: row.kind, outcome, label, message: outcome === 'denied' ? denialMessage(row.return_code) : outcome === 'cancelled' ? 'Este pagamento foi cancelado.' : null};
}

/**
 * Prepara a página de pagamento: chaves de uso único para o formulário de cartão (Silent Order Post) e para
 * a autenticação do banco (3DS), parcelas e dados de cobrança do cliente.
 */
export async function paymentSession(userId: string, orderId: string, clientIp: string | null = null) {
  const cfg = requireConfig();
  await limit('cielo-sessao', userId, 40, 600);
  const state = await paymentState(userId, orderId);
  if (state.paid) return {state, environment: cfg.environment, cards: false, installments: [], sop: null, threeDs: null, billing: null};
  assertPayable({status: state.orderStatus, totalCents: state.totalCents, receivedCents: state.receivedCents, balanceCents: state.balanceCents});
  const customer = await customerOf(userId);
  const hosts = cieloHosts(cfg.environment);
  const [sop, threeDs] = await Promise.all([
    !cfg.sop ? Promise.resolve(null) : sopAccessToken(cfg).catch(error => { console.error('Cielo SOP:', (error as Error).message); return null; }),
    cfg.threeDs ? threeDsAccessToken(cfg).catch(error => { console.error('Cielo 3DS:', (error as Error).message); return null; }) : Promise.resolve(null),
  ]);
  const p = customer.profile;
  return {
    state, environment: cfg.environment, cards: Boolean(cfg.sop),
    installments: installmentOptions(state.balanceCents, cfg.maxInstallments, cfg.installmentsFromCents),
    sop: sop ? {accessToken: sop, script: hosts.sopScript} : null,
    threeDs: threeDs ? {accessToken: threeDs, script: hosts.mpiScript, environment: cfg.environment === 'sandbox' ? 'SDB' : 'PRD'} : null,
    billing: {
      document: customer.document, name: p.name, email: p.email, phone: brazilPhone(p.phone), ip: clientIp,
      street: [p.street, p.number].filter(Boolean).join(', '), complement: p.complement, district: p.district, city: p.city, state: p.state, cep: p.cep.replace(/\D/g, ''),
    },
  };
}

/** Telefone com o código do país (a autenticação do banco pede 55 + DDD + número). */
function brazilPhone(value: string) {
  const d = value.replace(/\D/g, '');
  return d.length === 10 || d.length === 11 ? '55' + d : d;
}

const text = (value: unknown, max: number) => typeof value === 'string' && value.length <= max ? value : undefined;

/** Cobra no cartão (crédito à vista ou em até 5× sem juros, ou débito autenticado pelo banco). */
export async function payWithCard(userId: string, body: Record<string, unknown>) {
  const cfg = requireConfig();
  const orderId = String(body.orderId ?? '');
  const kind = body.kind === 'debit' ? 'debit' : body.kind === 'credit' ? 'credit' : null;
  if (!kind) throw new AdminError('Escolha crédito ou débito.', 400);
  if (!cfg.sop) throw new AdminError('O pagamento com cartão ainda não está disponível pelo site. Use o Pix.', 409);
  if (typeof body.paymentToken !== 'string' || !/^[0-9a-f-]{36}$/i.test(body.paymentToken)) throw new AdminError('Os dados do cartão não chegaram à Cielo. Tente de novo.', 400);
  const brand = (kind === 'credit' ? CREDIT_BRANDS : DEBIT_BRANDS).find(b => b === body.brand) as CardBrand | undefined;
  if (!brand) throw new AdminError(kind === 'debit' ? 'No débito aceitamos Visa, Mastercard e Elo.' : 'Bandeira não aceita. Use Visa, Mastercard, Elo, Amex ou Aura.', 400);
  const last4 = typeof body.last4 === 'string' && /^\d{4}$/.test(body.last4) ? body.last4 : null;
  const amountCents = Number(body.amountCents);
  let threeDs: ThreeDsResult | null = null;
  if (kind === 'debit') {
    if (!cfg.threeDs) throw new AdminError('O cartão de débito ainda não está disponível. Use o crédito ou o Pix.', 409);
    const raw = (body.threeDs && typeof body.threeDs === 'object' ? body.threeDs : {}) as Record<string, unknown>;
    threeDs = {Cavv: text(raw.Cavv, 100), Xid: text(raw.Xid, 100), Eci: text(raw.Eci, 4), Version: text(raw.Version, 4), ReferenceId: text(raw.ReferenceId, 100)};
    if (!threeDs.Cavv && !threeDs.Eci) throw new AdminError('O banco não confirmou o cartão de débito. Tente de novo ou use outra forma.', 400);
  }
  const order = await loadOrder(userId, orderId);
  assertPayable(order);
  const options = installmentOptions(order.balanceCents, cfg.maxInstallments, cfg.installmentsFromCents);
  const installments = kind === 'debit' ? 1 : Number(body.installments);
  if (!options.some(o => o.installments === installments)) throw new AdminError('Escolha uma das parcelas da lista.', 400);
  await limit('cielo-cartao', userId, 8, 3600);
  const customer = await customerOf(userId);
  const attempt = await createAttempt({orderId, userId, kind, amountCents, installments, brand, last4});
  const row = (await getRow(attempt.id))!;
  try {
    const sale = await createSale(cfg, cardSaleBody({
      merchantOrderId: attempt.merchantOrderId, customer, amountCents, kind, installments, paymentToken: body.paymentToken, brand, softDescriptor: cfg.softDescriptor, threeDs,
    }));
    const outcome = await applyPayment(row, sale.Payment);
    if (outcome === 'paid') await settle(row.id);
    else if (outcome === 'pending') after(() => delay(15_000).then(() => reconcile(row.id)));
  } catch (error) {
    if (!(error instanceof CieloError)) throw error;
    if (error.unknown) {
      // Não sabemos se cobrou: confere pelo número do pedido daqui a pouco. A página consulta sozinha.
      after(() => delay(15_000).then(() => reconcile(row.id)));
    } else {
      console.error('Cielo recusou a venda:', error.message);
      await getDatabase().query('UPDATE zangraf_cielo_payments SET status=0,return_message=$2,updated_at=now(3) WHERE id=$1', [row.id, error.message.slice(0, 255)]);
      throw new AdminError('Não foi possível processar este cartão. Confira os dados ou use outra forma de pagamento.', 422);
    }
  }
  return paymentState(userId, orderId);
}

/** Gera (ou reaproveita) o QR Code do Pix para o saldo do pedido. */
export async function payWithPix(userId: string, orderId: string) {
  const cfg = requireConfig();
  const state = await paymentState(userId, orderId);
  if (state.paid) return state;
  assertPayable({status: state.orderStatus, totalCents: state.totalCents, receivedCents: state.receivedCents, balanceCents: state.balanceCents});
  if (state.pix && new Date(state.pix.expiresAt).getTime() > Date.now() + 3 * 60_000) return state;
  await limit('cielo-pix', userId, 15, 3600);
  const customer = await customerOf(userId);
  const attempt = await createAttempt({orderId, userId, kind: 'pix', amountCents: state.balanceCents, installments: 1, brand: null, last4: null});
  const row = (await getRow(attempt.id))!;
  try {
    const sale = await createSale(cfg, pixSaleBody({merchantOrderId: attempt.merchantOrderId, customer, amountCents: state.balanceCents, provider: cfg.pixProvider}));
    const payment = sale.Payment;
    if (!payment?.QrCodeString) throw new CieloError('A Cielo não devolveu o QR Code do Pix.', null);
    await applyPayment(row, payment);
    await getDatabase().query('UPDATE zangraf_cielo_payments SET pix_code=$2,pix_image=$3,pix_expires_at=now(3)+INTERVAL $4 SECOND WHERE id=$1',
      [row.id, payment.QrCodeString, payment.QrCodeBase64Image && /^[A-Za-z0-9+/=]+$/.test(payment.QrCodeBase64Image) ? payment.QrCodeBase64Image : null, PIX_EXPIRATION_SECONDS]);
  } catch (error) {
    if (!(error instanceof CieloError)) throw error;
    console.error('Cielo Pix:', error.message);
    await getDatabase().query('UPDATE zangraf_cielo_payments SET status=0,return_message=$2,updated_at=now(3) WHERE id=$1', [row.id, error.message.slice(0, 255)]);
    throw new AdminError('Não foi possível gerar o Pix agora. Tente de novo em instantes ou use o cartão.', 502);
  }
  return paymentState(userId, orderId);
}

const delay = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

/** Conferência depois da resposta (venda sem resposta ou pendente). Envia à produção ali mesmo, se pagou. */
async function reconcile(rowId: string) {
  const cfg = getCieloConfig();
  const row = await getRow(rowId);
  if (!cfg || !row || row.receipt_id) return;
  await refreshRow(cfg, row, {inline: true}).catch(error => console.error('Cielo: conferência falhou:', (error as Error).message));
}

/**
 * Aviso da Cielo (Notification Post): traz só o PaymentId. O site não confia no aviso: consulta a Cielo
 * e só age sobre pagamentos que ele mesmo criou.
 */
export async function handleNotification(paymentId: string) {
  const cfg = getCieloConfig();
  if (!cfg || !/^[0-9a-f-]{36}$/i.test(paymentId)) return false;
  const found = await getDatabase().query<Row>('SELECT * FROM zangraf_cielo_payments WHERE payment_id=$1', [paymentId]);
  if (!found.rowCount) return false;
  await refreshRow(cfg, found.rows[0]);
  return true;
}
