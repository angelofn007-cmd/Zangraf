import 'server-only';
import {createHash} from 'node:crypto';
import {getDatabase} from '../db';
import {getPrintModels} from '../diagrammer-models';
import {producao, ProducaoError, getProducaoConfig} from './client';
import {
  checkAgainstAny, documentKey, documentSearchTerms, MapperError, maskDocument, orderToOsBody, osNumber, pickSaxCustomer, profileToClienteBody, siteCapaSpecs, siteLaminaSpecs,
  type CustomerProfile, type DimensionCheck, type ProductMap, type SiteModelLike, type SiteOrderItem,
} from './mappers';
import type {OsConsulta, OsResposta, ProdutoSaxDetalhe, WebhookPayload} from './types';
import {setProductionStatus} from '../order-events';
import {parseFtpConfig} from './ftp-config';
import {expectedPrintFiles} from '@/lib/order-rules';
import {productionStatusFrom, PRODUCTION_LABELS, statusFromOs} from '@/lib/production-status';
import {
  blankCount, CAPA_REGRAS, defaultCapaRegra, defaultSlots, mergeSlots, normalizeSlots, saxTipo,
  type CapaRegra, type ProductLike, type SaxSlot, type SaxTipo,
} from '@/lib/sax-codes.mjs';

/** Erro de negócio com status HTTP e mensagem pronta para a administração. */
export class SyncError extends Error { constructor(message: string, public status = 400) { super(message); this.name = 'SyncError'; } }

export function errorInfo(error: unknown): {message: string; status: number} {
  if (error instanceof ProducaoError) return {message: error.message, status: error.status >= 500 || error.status === 401 ? 502 : error.status};
  if (error instanceof MapperError || error instanceof SyncError) return {message: error.message, status: error instanceof SyncError ? error.status : 400};
  return {message: 'Não foi possível concluir a integração com a produção.', status: 500};
}

/** Trilha de auditoria. Nunca grava tokens; falhas no registro não interrompem a operação. */
export async function logSax(action: string, target: string | null, ok: boolean, status: number | null, message: string | null) {
  try {
    await getDatabase().query('INSERT INTO zangraf_sax_log(action,target,ok,status,message) VALUES($1,$2,$3,$4,$5)', [action, target?.slice(0, 200) ?? null, ok, status, message?.slice(0, 500) ?? null]);
  } catch { /* tabela ainda não criada: ignora */ }
}

async function withLog<T>(action: string, target: string | null, run: () => Promise<T>, success?: (result: T) => string): Promise<T> {
  try {
    const result = await run();
    await logSax(action, target, true, 200, success ? success(result) : null);
    return result;
  } catch (error) {
    const info = errorInfo(error);
    await logSax(action, target, false, error instanceof ProducaoError ? error.status : info.status, info.message);
    throw error;
  }
}

export async function recentLog(limit = 60) {
  const result = await getDatabase().query('SELECT CAST(id AS CHAR) AS id,at,action,target,ok,status,message FROM zangraf_sax_log ORDER BY at DESC LIMIT $1', [Math.min(Math.max(limit, 1), 200)]);
  return result.rows;
}

// ---------------- Clientes do site ----------------
export type CustomerTier = 'primario' | 'certificado' | 'todos';
export type SiteCustomer = {
  id: string; name: string; email: string; created_at: string; kind: 'F' | 'J' | null; document_masked: string; city: string | null; state: string | null;
  certified: boolean; sax_client_id: number | null; sax_synced_at: string | null; sax_error: string | null;
};

async function profilesTableExists() {
  const result = await getDatabase().query("SELECT count(*) AS n FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name='zangraf_customer_profiles'");
  return Number(result.rows[0]?.n) > 0;
}

/**
 * Lista contas do site com o cadastro de cliente (zangraf_customer_profiles).
 * "Login primário" = sem cadastro certificado; "Com certificado" = certified_at preenchido.
 * Equivale a listProfiles() de customer-profile.ts, mas também funciona antes da migração 016.
 */
export async function listSiteCustomers({tier = 'todos', search = '', limit = 50, offset = 0}: {tier?: CustomerTier; search?: string; limit?: number; offset?: number}) {
  const db = getDatabase();
  const q = search.trim().slice(0, 120);
  // Documento: letras e números (CNPJ alfanumérico); só vale como documento se tiver algum número.
  const key = documentKey(q);
  const digits = /\d/.test(key) ? key : '';
  limit = Math.min(Math.max(limit, 1), 100); offset = Math.max(offset, 0);
  const hasProfiles = await profilesTableExists();
  if (!hasProfiles) {
    if (tier === 'certificado') return {customers: [], total: 0, profiles: false};
    const where = `($1 = '' OR INSTR(u.name,$1) > 0 OR INSTR(u.email,$1) > 0)`;
    const [rows, count] = await Promise.all([
      db.query(`SELECT u.id,u.name,u.email,u.createdAt AS created_at FROM \`user\` u WHERE ${where} ORDER BY u.createdAt DESC LIMIT $2 OFFSET $3`, [q, limit, offset]),
      db.query(`SELECT count(*) AS total FROM \`user\` u WHERE ${where}`, [q]),
    ]);
    return {customers: rows.rows.map(row => ({...row, kind: null, document_masked: '', city: null, state: null, certified: false, sax_client_id: null, sax_synced_at: null, sax_error: null})) as SiteCustomer[], total: count.rows[0].total as number, profiles: false};
  }
  const where = `($1 = 'todos' OR ($1 = 'certificado' AND p.certified_at IS NOT NULL) OR ($1 = 'primario' AND p.certified_at IS NULL))
    AND ($2 = '' OR INSTR(u.name,$2) > 0 OR INSTR(u.email,$2) > 0 OR ($3 <> '' AND INSTR(coalesce(p.document,''),$3) > 0))`;
  const [rows, count] = await Promise.all([
    db.query(`SELECT u.id,u.name,u.email,u.createdAt AS created_at,p.kind,p.document,p.city,p.state,p.certified_at,p.sax_client_id,p.sax_synced_at,p.sax_error
      FROM \`user\` u LEFT JOIN zangraf_customer_profiles p ON p.user_id=u.id WHERE ${where} ORDER BY u.createdAt DESC LIMIT $4 OFFSET $5`, [tier, q, digits.length >= 3 ? digits : '', limit, offset]),
    db.query(`SELECT count(*) AS total FROM \`user\` u LEFT JOIN zangraf_customer_profiles p ON p.user_id=u.id WHERE ${where}`, [tier, q, digits.length >= 3 ? digits : '']),
  ]);
  return {
    customers: rows.rows.map(row => ({
      id: row.id, name: row.name, email: row.email, created_at: row.created_at, kind: row.kind ?? null, document_masked: maskDocument(row.document),
      city: row.city ?? null, state: row.state ?? null, certified: !!row.certified_at, sax_client_id: row.sax_client_id ?? null,
      sax_synced_at: row.sax_synced_at ?? null, sax_error: row.sax_error ?? null,
    })) as SiteCustomer[],
    total: count.rows[0].total as number, profiles: true,
  };
}

async function loadProfile(userId: string): Promise<CustomerProfile | null> {
  if (!await profilesTableExists()) return null;
  const result = await getDatabase().query<CustomerProfile>('SELECT * FROM zangraf_customer_profiles WHERE user_id=$1', [userId]);
  return result.rows[0] ?? null;
}

/** Procura o cliente no SAX pelo CPF/CNPJ; se não achar, pelo e-mail (usuários da produção) e pelo nome. */
async function findSaxCustomer(profile: CustomerProfile, email: string | null) {
  const search = async (term: string) => { const r = await producao.buscarClientes(term); return Array.isArray(r) ? r : []; };
  for (const term of documentSearchTerms(profile.document)) {
    const found = pickSaxCustomer(await search(term), profile.document);
    if (found) return found;
  }
  // Só o e-mail confirmado da conta: o do formulário pode ser o de outra pessoa.
  let userName: string | null = null;
  if (email) {
    try { userName = (await producao.perfilUsuario(email)).nome?.trim() || null; }
    catch (error) { if (!(error instanceof ProducaoError && error.status === 404)) throw error; }
  }
  for (const name of new Set([userName, profile.name?.trim()])) {
    if (!name || name.length < 3) continue;
    const found = pickSaxCustomer(await search(name), profile.document, name === userName ? userName : null);
    if (found) return found;
  }
  return null;
}

/**
 * Liga o cliente com certificado ao SAX: usa o cadastro que já existe lá ou cria um novo (POST /cliente).
 * Quem tem só o login primário nunca é procurado nem criado. A trava evita criar o mesmo cliente duas vezes.
 */
export async function sendCustomer(userId: string): Promise<{saxClientId: number; nome: string; existente: boolean}> {
  if (!getProducaoConfig()) throw new SyncError('Produção não conectada.', 503);
  const db = getDatabase();
  const client = await db.connect();
  const lock = 'zangraf-sax-' + createHash('sha256').update(userId).digest('hex').slice(0, 40);
  let locked = false;
  try {
    locked = Number((await client.query('SELECT GET_LOCK($1,60) AS ok', [lock])).rows[0]?.ok) === 1;
    if (!locked) throw new SyncError('Este cliente já está sendo enviado ao SAX. Aguarde um instante.', 409);
    const profile = await loadProfile(userId);
    if (!profile?.certified_at) throw new SyncError('Só clientes com certificado são enviados ao SAX.', 409);
    if (profile.sax_client_id) return {saxClientId: Number(profile.sax_client_id), nome: profile.name ?? '', existente: true};
    return await withLog('cliente.enviar', userId, async () => {
      const body = profileToClienteBody(profile);
      const account = (await db.query('SELECT email,emailVerified FROM `user` WHERE id=$1', [userId])).rows[0];
      const found = await findSaxCustomer(profile, account?.emailVerified ? String(account.email) : null);
      const result = found ? {id: found.codigo, nome: found.nome, existente: true} : {...await producao.cadastrarCliente(body), existente: false};
      if (!Number.isInteger(result.id) || result.id <= 0) throw new SyncError('A produção não devolveu o código do cliente.', 502);
      // O documento precisa ser o mesmo: se o cliente o trocou durante a busca, o número não vale.
      const saved = await db.query('UPDATE zangraf_customer_profiles SET sax_client_id=$2,sax_synced_at=now(3),sax_error=NULL,updated_at=now(3) WHERE user_id=$1 AND kind=$3 AND document=$4', [userId, result.id, profile.kind, profile.document]);
      if (!saved.rowCount) throw new SyncError('O cadastro mudou durante o envio. Ele será enviado de novo.', 409);
      return {saxClientId: result.id, nome: result.nome, existente: result.existente};
    }, r => `${r.existente ? 'Já existia' : 'Cadastrado'} no SAX como #${r.saxClientId}`);
  } catch (error) {
    await db.query('UPDATE zangraf_customer_profiles SET sax_error=$2,updated_at=now(3) WHERE user_id=$1 AND sax_client_id IS NULL', [userId, errorInfo(error).message]).catch(() => undefined);
    throw error;
  } finally {
    if (locked) await client.query('SELECT RELEASE_LOCK($1)', [lock]).catch(() => undefined);
    client.release();
  }
}

/** Envio automático, sem atrapalhar quem chamou: o erro fica guardado no cadastro e aparece na administração. */
export async function autoSendCustomer(userId: string) {
  if (!getProducaoConfig()) return;
  await sendCustomer(userId).catch(() => undefined);
}

/** Envia os clientes com certificado que ainda não têm número. Quem deu erro espera 10 minutos. */
export async function sendPendingCustomers(limit = 10) {
  if (!getProducaoConfig() || !await profilesTableExists()) return {sent: 0, failed: 0};
  const rows = await getDatabase().query(`SELECT user_id FROM zangraf_customer_profiles WHERE certified_at IS NOT NULL AND sax_client_id IS NULL
    AND (sax_error IS NULL OR updated_at < now(3) - INTERVAL 10 MINUTE) ORDER BY updated_at LIMIT ${Math.min(Math.max(Math.trunc(limit), 1), 50)}`);
  let sent = 0, failed = 0;
  for (const row of rows.rows) await sendCustomer(String(row.user_id)).then(() => { sent++; }, () => { failed++; });
  return {sent, failed};
}

// ---------------- Mapa de produtos ----------------
export type ProductMapRow = ProductMap & {snapshot: MapSnapshot | null; checkedAt: string | null; updatedAt: string};
export type MapSnapshot = {
  lamina?: {codigo: number; descricao: string; dimensoes: ProdutoSaxDetalhe['dimensoes']; ativo: boolean} | null;
  capa?: {codigo: number; descricao: string; dimensoes: ProdutoSaxDetalhe['dimensoes']; ativo: boolean} | null;
  estojo?: {codigo: number; descricao: string; dimensoes: ProdutoSaxDetalhe['dimensoes']; ativo: boolean} | null;
  checks?: {lamina: DimensionCheck | null; capa: DimensionCheck | null};
  capaCombina?: boolean | null;
  erro?: string;
};

const rowToMap = (row: Record<string, unknown>): ProductMapRow => ({
  siteProductId: String(row.site_product_id), laminaCodigo: row.lamina_codigo === null || row.lamina_codigo === undefined ? null : Number(row.lamina_codigo),
  tipo: (['album', 'estojo', 'acessorio', 'kit'] as const).find(t => t === row.tipo) ?? 'album',
  capaCodigo: row.capa_codigo === null ? null : Number(row.capa_codigo), estojoCodigo: row.estojo_codigo === null ? null : Number(row.estojo_codigo),
  laminaQuantidade: row.lamina_quantidade === 'por_album' ? 'por_album' : 'por_lamina',
  snapshot: (row.snapshot as MapSnapshot) ?? null, checkedAt: row.checked_at ? String(row.checked_at) : null, updatedAt: String(row.updated_at),
});

const rowToSlot = (row: Record<string, unknown>): SaxSlot => ({
  parte: row.parte as SaxSlot['parte'], ordem: Number(row.ordem), rotulo: String(row.rotulo ?? ''),
  laminasDe: row.laminas_de === null ? null : Number(row.laminas_de), laminasAte: row.laminas_ate === null ? null : Number(row.laminas_ate),
  gramatura: typeof row.gramatura === 'string' ? row.gramatura : null, acabamento: typeof row.acabamento === 'string' ? row.acabamento : null,
  codigo: row.codigo === null ? null : Number(row.codigo),
});

/** Espaços de código salvos, por produto. */
async function savedSlots(siteProductId?: string): Promise<Map<string, SaxSlot[]>> {
  const result = siteProductId
    ? await getDatabase().query('SELECT * FROM zangraf_sax_product_codes WHERE site_product_id=$1 ORDER BY parte,ordem', [siteProductId])
    : await getDatabase().query('SELECT * FROM zangraf_sax_product_codes ORDER BY site_product_id,parte,ordem');
  const byProduct = new Map<string, SaxSlot[]>();
  for (const row of result.rows) {
    const id = String(row.site_product_id);
    byProduct.set(id, [...(byProduct.get(id) ?? []), rowToSlot(row)]);
  }
  return byProduct;
}

export async function listProductMaps(): Promise<ProductMapRow[]> {
  const [result, slots] = await Promise.all([
    getDatabase().query('SELECT * FROM zangraf_sax_product_map ORDER BY site_product_id'),
    savedSlots().catch(() => new Map<string, SaxSlot[]>()),
  ]);
  return result.rows.map(row => {
    const map = rowToMap(row);
    const own = slots.get(map.siteProductId);
    return own?.length ? {...map, slots: own} : map;
  });
}

// ---------------- Códigos SAX por produto (lâmina, capa por faixa, componentes) ----------------
export type ProductCodes = {
  siteProductId: string; name: string; tipo: SaxTipo; capaRegra: CapaRegra; laminaQuantidade: 'por_lamina' | 'por_album';
  slots: SaxSlot[]; saved: boolean; blank: number;
};

async function loadSiteProduct(siteProductId: string): Promise<ProductLike & {name?: string}> {
  // O id vai junto: os limites de lâminas por produto (SHEET_LIMITS) dependem dele.
  if (!/^[-a-zA-Z0-9]{1,100}$/.test(siteProductId)) throw new SyncError('Produto do site inválido.');
  const found = await getDatabase().query('SELECT data FROM zangraf_products WHERE id=$1', [siteProductId]);
  if (!found.rowCount) throw new SyncError('Produto do site não encontrado.', 404);
  return {...found.rows[0].data, id: siteProductId};
}

/** Códigos de um produto: os salvos junto com os espaços padrão da regra (em branco). */
export async function getProductCodes(siteProductId: string): Promise<ProductCodes> {
  const product = await loadSiteProduct(siteProductId);
  const map = await getDatabase().query('SELECT * FROM zangraf_sax_product_map WHERE site_product_id=$1', [siteProductId]);
  const row = map.rows[0];
  const tipo = saxTipo(product);
  const capaRegra: CapaRegra = CAPA_REGRAS.includes(row?.capa_regra) ? row.capa_regra : defaultCapaRegra(product);
  const saved = (await savedSlots(siteProductId)).get(siteProductId) ?? [];
  const slots = mergeSlots(product, capaRegra, saved);
  return {
    siteProductId, name: product.name ?? siteProductId, tipo, capaRegra,
    laminaQuantidade: row?.lamina_quantidade === 'por_album' ? 'por_album' : 'por_lamina',
    slots, saved: Boolean(row), blank: blankCount(slots),
  };
}

/**
 * Salva os códigos de um produto (todos podem ficar em branco). Substitui os espaços salvos
 * e mantém as colunas lamina_codigo/capa_codigo/estojo_codigo para a conferência de medidas.
 */
export async function saveProductCodes(siteProductId: string, input: Record<string, unknown>): Promise<ProductCodes> {
  const product = await loadSiteProduct(siteProductId);
  const tipo = saxTipo(product);
  const capaRegra: CapaRegra = CAPA_REGRAS.includes(input.capaRegra as CapaRegra) ? input.capaRegra as CapaRegra : defaultCapaRegra(product);
  const modo = input.laminaQuantidade === 'por_album' ? 'por_album' : 'por_lamina';
  let slots: SaxSlot[];
  try { slots = normalizeSlots(input.slots, tipo); } catch (error) { throw new SyncError((error as Error).message); }
  const lamina = slots.find(s => s.parte === 'lamina')?.codigo ?? null;
  const capas = slots.filter(s => s.parte === 'capa');
  const capa = capas.length === 1 ? capas[0].codigo : capas.find(s => s.codigo)?.codigo ?? null;
  const componente = tipo === 'estojo' ? slots.find(s => s.parte === 'componente')?.codigo ?? null : null;
  const laminaLegada = tipo === 'acessorio' ? slots.find(s => s.parte === 'componente')?.codigo ?? null : lamina;
  const client = await getDatabase().connect();
  try {
    await client.query('BEGIN');
    await client.query(`INSERT INTO zangraf_sax_product_map(site_product_id,tipo,capa_regra,lamina_quantidade,lamina_codigo,capa_codigo,estojo_codigo,updated_at)
      VALUES($1,$2,$3,$4,$5,$6,$7,now(3)) AS novo
      ON DUPLICATE KEY UPDATE
        snapshot=CASE WHEN zangraf_sax_product_map.lamina_codigo <=> novo.lamina_codigo AND zangraf_sax_product_map.capa_codigo <=> novo.capa_codigo AND zangraf_sax_product_map.estojo_codigo <=> novo.estojo_codigo THEN zangraf_sax_product_map.snapshot END,
        checked_at=CASE WHEN zangraf_sax_product_map.lamina_codigo <=> novo.lamina_codigo AND zangraf_sax_product_map.capa_codigo <=> novo.capa_codigo AND zangraf_sax_product_map.estojo_codigo <=> novo.estojo_codigo THEN zangraf_sax_product_map.checked_at END,
        tipo=novo.tipo,capa_regra=novo.capa_regra,lamina_quantidade=novo.lamina_quantidade,
        lamina_codigo=novo.lamina_codigo,capa_codigo=novo.capa_codigo,estojo_codigo=novo.estojo_codigo,updated_at=now(3)`,
      [siteProductId, tipo, capaRegra, modo, laminaLegada, capa, componente]);
    await client.query('DELETE FROM zangraf_sax_product_codes WHERE site_product_id=$1', [siteProductId]);
    for (const slot of slots) {
      await client.query('INSERT INTO zangraf_sax_product_codes(site_product_id,parte,ordem,rotulo,laminas_de,laminas_ate,gramatura,acabamento,codigo) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)',
        [siteProductId, slot.parte, slot.ordem, slot.rotulo, slot.laminasDe, slot.laminasAte, slot.gramatura ?? null, slot.acabamento ?? null, slot.codigo]);
    }
    await client.query('COMMIT');
  } catch (error) { await client.query('ROLLBACK'); throw error; } finally { client.release(); }
  const filled = slots.length - blankCount(slots);
  await logSax('codigos.salvar', siteProductId, true, null, `${filled} de ${slots.length} códigos preenchidos`);
  return getProductCodes(siteProductId);
}

/** Cria os espaços em branco de todos os produtos que ainda não têm códigos. Devolve quantos foram criados. */
export async function ensureBlankCodes(): Promise<number> {
  const products = await getDatabase().query('SELECT p.id,p.data FROM zangraf_products p LEFT JOIN zangraf_sax_product_map m ON m.site_product_id=p.id WHERE m.site_product_id IS NULL');
  for (const row of products.rows) {
    const product = {...row.data, id: String(row.id)};
    const regra = defaultCapaRegra(product);
    await saveProductCodes(String(row.id), {capaRegra: regra, slots: defaultSlots(product, regra)});
  }
  return products.rowCount;
}

const code = (value: unknown, label: string, required: boolean): number | null => {
  if ((value === null || value === undefined || value === '') && !required) return null;
  const n = Number(value);
  if (!Number.isInteger(n) || n <= 0 || n > 2_000_000_000) throw new SyncError(`Informe um código válido para ${label}.`);
  return n;
};

export async function saveProductMap(input: Record<string, unknown>): Promise<ProductMapRow> {
  const id = typeof input.siteProductId === 'string' ? input.siteProductId.trim() : '';
  if (!/^[-a-zA-Z0-9]{1,100}(@[^@]{1,40})?$/.test(id)) throw new SyncError('Produto do site inválido.');
  const base = id.split('@')[0];
  const exists = await getDatabase().query('SELECT 1 FROM zangraf_products WHERE id=$1', [base]);
  if (!exists.rowCount) throw new SyncError('Produto do site não encontrado.', 404);
  const lamina = code(input.laminaCodigo, 'a lâmina', true)!;
  const capa = code(input.capaCodigo, 'a capa', false);
  const estojo = code(input.estojoCodigo, 'o estojo', false);
  const modo = input.laminaQuantidade === 'por_album' ? 'por_album' : 'por_lamina';
  const db = getDatabase();
  // snapshot/checked_at primeiro: no MySQL cada SET já enxerga os valores atualizados antes dele.
  await db.query(`INSERT INTO zangraf_sax_product_map(site_product_id,lamina_codigo,capa_codigo,estojo_codigo,lamina_quantidade,snapshot,checked_at,updated_at)
    VALUES($1,$2,$3,$4,$5,NULL,NULL,now(3)) AS novo
    ON DUPLICATE KEY UPDATE
      snapshot=CASE WHEN zangraf_sax_product_map.lamina_codigo=novo.lamina_codigo AND zangraf_sax_product_map.capa_codigo <=> novo.capa_codigo AND zangraf_sax_product_map.estojo_codigo <=> novo.estojo_codigo THEN zangraf_sax_product_map.snapshot END,
      checked_at=CASE WHEN zangraf_sax_product_map.lamina_codigo=novo.lamina_codigo AND zangraf_sax_product_map.capa_codigo <=> novo.capa_codigo AND zangraf_sax_product_map.estojo_codigo <=> novo.estojo_codigo THEN zangraf_sax_product_map.checked_at END,
      lamina_codigo=novo.lamina_codigo,capa_codigo=novo.capa_codigo,estojo_codigo=novo.estojo_codigo,
      lamina_quantidade=novo.lamina_quantidade,updated_at=now(3)`, [id, lamina, capa, estojo, modo]);
  const result = await db.query('SELECT * FROM zangraf_sax_product_map WHERE site_product_id=$1', [id]);
  await logSax('mapa.salvar', id, true, null, `Lâmina ${lamina}${capa ? ', capa ' + capa : ''}${estojo ? ', estojo ' + estojo : ''}`);
  return rowToMap(result.rows[0]);
}

export async function deleteProductMap(siteProductId: string) {
  await getDatabase().query('DELETE FROM zangraf_sax_product_map WHERE site_product_id=$1', [siteProductId]);
  await logSax('mapa.remover', siteProductId, true, null, null);
}

const brief = (p: ProdutoSaxDetalhe | null) => p ? {codigo: p.codigo, descricao: p.descricao, dimensoes: p.dimensoes, ativo: p.ativo} : null;

/** "Conferir medidas": busca as dimensões no SAX e compara com o modelo de impressão do site. */
export async function checkProductMap(siteProductId: string): Promise<ProductMapRow> {
  const db = getDatabase();
  const found = await db.query('SELECT * FROM zangraf_sax_product_map WHERE site_product_id=$1', [siteProductId]);
  if (!found.rowCount) throw new SyncError('Associação não encontrada.', 404);
  const map = rowToMap(found.rows[0]);
  const [base, stock] = siteProductId.split('@');
  const snapshot = await withLog('mapa.conferir', siteProductId, async (): Promise<MapSnapshot> => {
    const fetchOr404 = async (codigo: number | null) => {
      if (!codigo) return null;
      try { return await producao.produto(codigo); }
      catch (error) { if (error instanceof ProducaoError && error.status === 404) throw new SyncError(`O código ${codigo} não existe no SAX.`, 404); throw error; }
    };
    const [lamina, capa, estojo] = await Promise.all([fetchOr404(map.laminaCodigo), fetchOr404(map.capaCodigo), fetchOr404(map.estojoCodigo)]);
    const models: SiteModelLike[] = (await getPrintModels()).filter(m => m.productId === base)
      .map(m => ({...m, variants: stock ? m.variants.filter(v => v.stock === stock) : m.variants}))
      .filter(m => m.variants.length);
    const laminaSpecs = models.flatMap(siteLaminaSpecs), capaSpecs = models.flatMap(siteCapaSpecs);
    return {
      lamina: brief(lamina), capa: brief(capa), estojo: brief(estojo),
      checks: {lamina: lamina ? checkAgainstAny(laminaSpecs, lamina.dimensoes) : null, capa: capa ? checkAgainstAny(capaSpecs, capa.dimensoes) : null},
      // O detalhe de um produto "Foto" traz as encadernações que combinam com ele.
      capaCombina: capa && lamina?.encadernacoes ? lamina.encadernacoes.some(e => e.codigo === capa.codigo) : null,
    };
  }, s => [s.checks?.lamina?.ok === false ? 'Lâmina ⚠' : 'Lâmina ✓', s.checks?.capa ? (s.checks.capa.ok ? 'Capa ✓' : 'Capa ⚠') : ''].filter(Boolean).join(' · '));
  await db.query('UPDATE zangraf_sax_product_map SET snapshot=$2,checked_at=now(3) WHERE site_product_id=$1', [siteProductId, JSON.stringify(snapshot)]);
  const result = await db.query('SELECT * FROM zangraf_sax_product_map WHERE site_product_id=$1', [siteProductId]);
  return rowToMap(result.rows[0]);
}

// ---------------- Pedido → OS ----------------
export type OrderSaxInfo = {
  id: string; sax_os: number | null; sax_pedido_id: number | null; sax_status: string | null; sax_synced_at: string | null; sax_error: string | null;
  production_status: string | null; production_status_at: string | null; sax_localizador: string | null;
};

export async function ordersSaxInfo(limit = 100): Promise<Record<string, OrderSaxInfo>> {
  try {
    const result = await getDatabase().query('SELECT id,sax_os,sax_pedido_id,sax_status,sax_synced_at,sax_error,production_status,production_status_at,sax_localizador FROM zangraf_orders ORDER BY created_at DESC LIMIT $1', [limit]);
    return Object.fromEntries(result.rows.map(row => [row.id, row as OrderSaxInfo]));
  } catch { return {}; }
}

export type ReadinessCheck = {key: string; label: string; ok: boolean; detail: string};

/**
 * Conferência antes de mandar o pedido à produção: tudo o que o POST /cliente e o POST /os pedem
 * precisa estar no banco do site. Não chama a API (só a conexão é verificada pela configuração).
 */
export async function orderReadiness(orderId: string): Promise<ReadinessCheck[]> {
  const db = getDatabase();
  const found = await db.query(`SELECT o.id,o.status,o.items,o.shipping_address,o.user_id,o.total_cents,o.sax_os,o.production_authorized_at,o.production_authorized_reason,u.name AS authorized_name
    FROM zangraf_orders o LEFT JOIN \`user\` u ON u.id=o.production_authorized_by WHERE o.id=$1`, [orderId]);
  if (!found.rowCount) throw new SyncError('Pedido não encontrado.', 404);
  const order = found.rows[0];
  const checks: ReadinessCheck[] = [];
  const add = (key: string, label: string, ok: boolean, detail: string) => checks.push({key, label, ok, detail});

  const [received, files] = await Promise.all([
    db.query('SELECT CAST(COALESCE(SUM(amount_cents),0) AS CHAR) AS total FROM zangraf_receipts WHERE order_id=$1', [orderId]),
    db.query('SELECT count(*) AS total, COALESCE(SUM(verified),0) AS verified FROM zangraf_order_files WHERE order_id=$1', [orderId]),
  ]);
  const total = order.total_cents === null ? null : Number(order.total_cents);
  const paidCents = Number(received.rows[0].total);
  const paid = ['paid', 'production', 'shipped'].includes(order.status) && total !== null && paidCents >= total;
  const authorized = !paid && Boolean(order.production_authorized_at) && order.status !== 'cancelled';
  add('pagamento', authorized ? 'Produção autorizada sem pagamento integral' : 'Pagamento integral confirmado', paid || authorized,
    paid ? 'Recebimentos cobrem o total do pedido.' :
    authorized ? `Autorizado por ${order.authorized_name ?? 'um administrador'}: ${order.production_authorized_reason ?? 'sem motivo registrado'}` : total === null ? 'O total do pedido ainda não foi definido.' : `Recebido ${(paidCents / 100).toLocaleString('pt-BR', {style: 'currency', currency: 'BRL'})} de ${(total / 100).toLocaleString('pt-BR', {style: 'currency', currency: 'BRL'})}.`);

  const fileTotal = Number(files.rows[0].total), fileOk = Number(files.rows[0].verified);
  let expected: number | null = 0;
  try {
    for (const item of Array.isArray(order.items) ? order.items : []) expected += expectedPrintFiles(item.product, item.configuration, item.productionModel).length;
  } catch { expected = null; }
  add('arquivos', 'Arquivos de impressão recebidos', expected !== null && order.status !== 'draft' && fileTotal === expected && fileOk === fileTotal,
    expected === null ? 'Não foi possível calcular os arquivos esperados (medidas do produto ausentes). Confira o álbum.'
      : expected ? `${fileOk} de ${expected} arquivos conferidos.` : 'Este pedido não tem arquivos de impressão.');

  const profile = await loadProfile(order.user_id);
  const fallback = Number(process.env.PRODUCAO_CLIENTE_PADRAO) > 0;
  let clienteOk = false, clienteDetail: string;
  if (profile?.sax_client_id) { clienteOk = true; clienteDetail = `Cliente #${profile.sax_client_id} no SAX.`; }
  else if (profile) {
    try { profileToClienteBody(profile); clienteOk = true; clienteDetail = 'Cadastro certificado e completo: será enviado ao gerar a OS.'; }
    catch (error) { clienteDetail = (error as Error).message; }
  } else clienteDetail = 'O cliente ainda não preencheu o cadastro completo (CPF/CNPJ e endereço).';
  if (!clienteOk && fallback) { clienteOk = true; clienteDetail += ' Será usado o cliente padrão da produção.'; }
  add('cliente', 'Cadastro do cliente para a produção', clienteOk, clienteDetail);

  try {
    const body = orderToOsBody({id: order.id, items: (Array.isArray(order.items) ? order.items : []) as SiteOrderItem[], notes: null}, await listProductMaps(), 1);
    add('codigos', 'Códigos SAX dos produtos', true, `${body.produtos.length} código(s) prontos para a OS.`);
  } catch (error) { add('codigos', 'Códigos SAX dos produtos', false, (error as Error).message); }

  const address = (order.shipping_address?.address ?? null) as Record<string, string> | null;
  const missing = address ? ([['name', 'nome'], ['cep', 'CEP'], ['address', 'rua'], ['number', 'número'], ['district', 'bairro'], ['city', 'cidade'], ['state', 'UF']] as const)
    .filter(([key]) => !String(address[key] ?? '').trim()).map(([, label]) => label) : ['endereço'];
  add('entrega', 'Endereço de entrega completo', !missing.length, missing.length ? 'Falta: ' + missing.join(', ') + '.' : 'Nome, CEP, rua, número, bairro, cidade e UF.');

  add('conexao', 'Produção conectada', Boolean(getProducaoConfig()), getProducaoConfig() ? 'Credencial configurada.' : 'Configure a URL e a credencial da API.');
  const ftp = parseFtpConfig(process.env);
  add('ftp', 'FTP da produção para os JPGs', expected === 0 || Boolean(ftp), expected === 0 ? 'Este pedido não tem JPGs para enviar.'
    : ftp ? `${ftp.host} · pasta ${ftp.folderTemplate}` : 'Configure PRODUCAO_FTP_HOST, PRODUCAO_FTP_USUARIO e PRODUCAO_FTP_SENHA.');
  if (order.sax_os) add('os', 'OS gerada', true, `OS ${order.sax_os}.`);
  return checks;
}

/**
 * Gera a OS no SAX para um pedido do site (POST /os). Usa o id do pedido como chave_integracao:
 * repetir o envio devolve a mesma OS (repetida: true), nunca cria outra.
 * Cliente do SAX: o informado pela administração, senão o do cadastro certificado do cliente,
 * senão PRODUCAO_CLIENTE_PADRAO (útil com token zgf_, que é ligado a um único cliente).
 */
export async function sendOrder(orderId: string, saxClientId?: number | null, userId?: string | null) {
  if (!/^[0-9a-f-]{36}$/i.test(orderId)) throw new SyncError('Pedido inválido.');
  const db = getDatabase();
  const found = await db.query('SELECT id,status,items,shipping_address,user_id,total_cents,sax_os FROM zangraf_orders WHERE id=$1', [orderId]);
  if (!found.rowCount) throw new SyncError('Pedido não encontrado.', 404);
  const order = found.rows[0];
  if (order.status === 'cancelled') throw new SyncError('Pedido cancelado não gera OS.', 409);
  // Os dados só vão para a produção depois do pagamento integral confirmado.
  await assertPaid(orderId, order.status, order.total_cents);
  if (!getProducaoConfig()) throw new SyncError('Produção não conectada.', 503);
  try {
    return await withLog('os.criar', orderId, async () => {
      let cliente = saxClientId ?? null;
      if (!cliente) {
        const profile = await loadProfile(order.user_id);
        if (profile?.sax_client_id) cliente = Number(profile.sax_client_id);
        else if (profile?.certified_at) cliente = (await sendCustomer(order.user_id)).saxClientId;
      }
      if (!cliente) {
        const fallback = Number(process.env.PRODUCAO_CLIENTE_PADRAO);
        if (Number.isInteger(fallback) && fallback > 0) cliente = fallback;
      }
      if (!cliente) throw new SyncError('O cliente não tem cadastro certificado no SAX. Escolha um cliente do SAX para esta OS.', 409);
      const maps = await listProductMaps();
      const body = orderToOsBody({id: order.id, items: (Array.isArray(order.items) ? order.items : []) as SiteOrderItem[], notes: order.shipping_address?.notes ?? null}, maps, cliente);
      const {status, data} = await producao.criarOs(body);
      await db.query("UPDATE zangraf_orders SET sax_os=$2,sax_pedido_id=$3,sax_status=COALESCE(sax_status,'OS gerada'),sax_synced_at=now(),sax_error=NULL WHERE id=$1", [orderId, data.os, data.pedido_id ?? null]);
      await saveOs(orderId, body.chave_integracao ?? orderId, body.observacoes ?? null, data);
      await setProductionStatus(db, orderId, 'OS_GERADA', {source: userId ? 'admin' : 'sistema', userId, detail: `OS ${data.os} gerada na produção${data.repetida ? ' (já existia)' : ''}`});
      // Só na primeira vez que a OS entra no pedido: depois disso os avisos já chegam direto nele.
      if (!order.sax_os) await applyStoredWebhooks(orderId, data.os, safeId(data.pedido_id));
      return {...data, httpStatus: status};
    }, r => `OS ${r.os}${r.repetida ? ' (já existia)' : ''} · total ${r.total_geral}`);
  } catch (error) {
    await db.query('UPDATE zangraf_orders SET sax_error=$2,sax_synced_at=now() WHERE id=$1', [orderId, errorInfo(error).message]).catch(() => undefined);
    throw error;
  }
}

/** Número inteiro que cabe na coluna INT; senão null (o corpo original fica guardado de qualquer jeito). */
const safeId = (value: unknown) => {
  const n = Math.trunc(Number(value));
  return Number.isSafeInteger(n) && n > 0 && n <= 2_147_483_647 ? n : null;
};

/**
 * Avisos que chegaram antes de a OS estar gravada no pedido (a produção pode avisar enquanto o POST /os
 * ainda responde) ficaram sem pedido correspondente: aplica agora, na ordem em que chegaram.
 */
async function applyStoredWebhooks(orderId: string, os: number, pedidoId: number | null) {
  const db = getDatabase();
  const hooks = await db.query('SELECT situacao,localizador FROM zangraf_sax_webhooks WHERE os=$1 OR ($2 IS NOT NULL AND pedido_id=$2) ORDER BY id', [String(os), pedidoId]);
  for (const hook of hooks.rows) {
    const status = productionStatusFrom(hook.situacao);
    if (status) await setProductionStatus(db, orderId, status, {source: 'producao', detail: `Aviso da produção: ${hook.situacao}`, localizador: hook.localizador});
  }
}

/** Data do SAX para DATE: aceita AAAA-MM-DD (também no começo de um ISO) e DD/MM/AAAA. */
const saxDate = (value: unknown): string | null => {
  if (typeof value !== 'string') return null;
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(value), br = /^(\d{2})\/(\d{2})\/(\d{4})/.exec(value);
  const [y, m, d] = iso ? [iso[1], iso[2], iso[3]] : br ? [br[3], br[2], br[1]] : [];
  return y && Number(m) >= 1 && Number(m) <= 12 && Number(d) >= 1 && Number(d) <= 31 ? `${y}-${m}-${d}` : null;
};

/**
 * Pedido liberado para a produção: pago por inteiro (situação paga ou além e recebimentos que cobrem o total)
 * ou autorizado por um administrador. Nada que venha do cliente libera um pedido.
 */
export async function assertPaid(orderId: string, status: string, totalCents: unknown) {
  if (status !== 'cancelled' && await isProductionAuthorized(orderId)) return;
  if (!['paid', 'production', 'shipped'].includes(status) || totalCents === null || totalCents === undefined)
    throw new SyncError('O pedido só vai para a produção depois do pagamento confirmado. Registre o recebimento integral primeiro.', 409);
  const received = await getDatabase().query('SELECT CAST(COALESCE(SUM(amount_cents),0) AS CHAR) AS total FROM zangraf_receipts WHERE order_id=$1', [orderId]);
  if (Number(received.rows[0].total) < Number(totalCents))
    throw new SyncError('Ainda há saldo a receber neste pedido. A OS só é gerada com o pagamento integral.', 409);
}

async function isProductionAuthorized(orderId: string) {
  const found = await getDatabase().query('SELECT production_authorized_at IS NOT NULL AS ok FROM zangraf_orders WHERE id=$1', [orderId]);
  return Boolean(Number(found.rows[0]?.ok));
}

/**
 * Um administrador libera a produção sem o pagamento integral (ex.: cliente com prazo combinado).
 * Só para pedidos já enviados pelo cliente e ainda não pagos; o motivo fica guardado no pedido.
 */
export async function authorizeProduction(orderId: string, userId: string, reason: string) {
  if (!/^[0-9a-f-]{36}$/i.test(orderId)) throw new SyncError('Pedido inválido.');
  const text = reason.trim().replace(/\s+/g, ' ');
  if (text.length < 5) throw new SyncError('Escreva o motivo da autorização (ao menos 5 letras).', 400);
  const updated = await getDatabase().query(`UPDATE zangraf_orders SET production_authorized_at=now(3),production_authorized_by=$2,production_authorized_reason=$3
    WHERE id=$1 AND status='awaiting_payment' AND production_authorized_at IS NULL`, [orderId, userId, text.slice(0, 300)]);
  if (!updated.rowCount) {
    const found = await getDatabase().query('SELECT status,production_authorized_at FROM zangraf_orders WHERE id=$1', [orderId]);
    if (!found.rowCount) throw new SyncError('Pedido não encontrado.', 404);
    if (found.rows[0].production_authorized_at) throw new SyncError('Este pedido já está autorizado para a produção.', 409);
    throw new SyncError(found.rows[0].status === 'draft' || found.rows[0].status === 'cancelled'
      ? 'Só dá para autorizar pedidos que o cliente já enviou e que não foram cancelados.'
      : 'Este pedido já está pago: não precisa de autorização.', 409);
  }
}

/** Inteiro positivo seguro (BIGINT) ou null. */
const positiveId = (value: unknown) => {
  const n = Number(value);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
};

/** Guarda a OS e os produtos devolvidos pelo POST /os ou pelo GET /os/<codigo>. */
async function saveOs(orderId: string | null, chave: string | null, observacoes: string | null, data: OsResposta | OsConsulta) {
  const db = getDatabase();
  const consulta = 'status' in data ? data as OsConsulta : null;
  try {
    await db.query(`INSERT INTO zangraf_sax_os(os,pedido_id,order_id,chave_integracao,cliente_codigo,cliente_nome,contrato,observacoes,status,status_descricao,situacao,data_cadastro,previsao_entrega,total_geral,repetida)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15) AS novo
      ON DUPLICATE KEY UPDATE pedido_id=COALESCE(novo.pedido_id,zangraf_sax_os.pedido_id),order_id=COALESCE(novo.order_id,zangraf_sax_os.order_id),
        chave_integracao=COALESCE(novo.chave_integracao,zangraf_sax_os.chave_integracao),cliente_codigo=novo.cliente_codigo,cliente_nome=novo.cliente_nome,
        contrato=COALESCE(novo.contrato,zangraf_sax_os.contrato),observacoes=COALESCE(novo.observacoes,zangraf_sax_os.observacoes),
        status=COALESCE(novo.status,zangraf_sax_os.status),status_descricao=COALESCE(novo.status_descricao,zangraf_sax_os.status_descricao),
        situacao=COALESCE(novo.situacao,zangraf_sax_os.situacao),data_cadastro=COALESCE(novo.data_cadastro,zangraf_sax_os.data_cadastro),
        previsao_entrega=COALESCE(novo.previsao_entrega,zangraf_sax_os.previsao_entrega),total_geral=COALESCE(novo.total_geral,zangraf_sax_os.total_geral),
        repetida=zangraf_sax_os.repetida OR novo.repetida,atualizado_em=now(3)`, [
      data.os, data.pedido_id ?? null, orderId, chave, data.cliente.codigo, data.cliente.nome ?? null, data.contrato ?? null,
      consulta?.observacoes ?? observacoes, consulta?.status ?? null, consulta?.status_descricao?.slice(0, 120) ?? null, consulta?.situacao?.slice(0, 10) ?? null,
      saxDate(consulta?.data_cadastro), saxDate(consulta?.previsao_entrega), data.total_geral ?? null, 'repetida' in data ? Boolean(data.repetida) : false,
    ]);
    // Os produtos são sempre a lista completa da OS: substitui os anteriores, guardando a OP quando vier.
    const previous = await db.query('SELECT codigo,id_item FROM zangraf_sax_os_produtos WHERE os=$1 AND id_item IS NOT NULL', [data.os]);
    const knownItem = new Map(previous.rows.map(row => [Number(row.codigo), Number(row.id_item)]));
    await db.query('DELETE FROM zangraf_sax_os_produtos WHERE os=$1', [data.os]);
    for (const produto of data.produtos ?? []) {
      const p = produto as {codigo: number; descricao?: string; quantidade: number; unitario?: number; total?: number; op?: unknown; id_item?: unknown; item?: unknown};
      await db.query('INSERT INTO zangraf_sax_os_produtos(os,codigo,descricao,quantidade,unitario,total,op,id_item) VALUES($1,$2,$3,$4,$5,$6,$7,$8)', [
        data.os, p.codigo, p.descricao ?? null, p.quantidade, p.unitario ?? null, p.total ?? null,
        p.op === null || p.op === undefined || p.op === '' ? null : String(p.op).slice(0, 30), positiveId(p.id_item ?? p.item) ?? knownItem.get(Number(p.codigo)) ?? null,
      ]);
    }
  } catch (error) {
    await logSax('os.guardar', `OS ${data.os}`, false, null, (error as Error).message);
  }
}

/**
 * "Atualizar situação": consulta a OS (GET /os/<codigo>), guarda o retorno e avança a situação
 * do pedido (OS gerada → em produção quando já existe OP). Faturado e Enviado chegam pelo webhook
 * ou pela equipe.
 */
export async function refreshOrderFromSax(orderId: string, userId?: string | null) {
  if (!getProducaoConfig()) throw new SyncError('Produção não conectada.', 503);
  const db = getDatabase();
  const found = await db.query('SELECT sax_os FROM zangraf_orders WHERE id=$1', [orderId]);
  if (!found.rowCount) throw new SyncError('Pedido não encontrado.', 404);
  const os = Number(found.rows[0].sax_os);
  if (!os) throw new SyncError('Este pedido ainda não tem OS na produção.', 409);
  return withLog('os.atualizar', orderId, async () => {
    const data = await producao.consultarOs(os);
    await saveOs(orderId, null, null, data);
    await db.query('UPDATE zangraf_orders SET sax_status=$2,sax_synced_at=now(),sax_error=NULL WHERE id=$1', [orderId, (data.status_descricao || data.situacao || null)?.slice(0, 80) ?? null]);
    const next = statusFromOs(data);
    const changed = await setProductionStatus(db, orderId, next, {source: userId ? 'admin' : 'sistema', userId, detail: `${PRODUCTION_LABELS[next]} (consulta da OS ${os})`});
    return {os, status: data.status, status_descricao: data.status_descricao, situacao: data.situacao, previsao_entrega: data.previsao_entrega, producao: next, mudou: changed};
  }, r => `OS ${r.os}: ${r.status_descricao ?? r.situacao ?? r.status}`);
}

// ---------------- Webhook ----------------
/**
 * Aviso da produção. Guarda o corpo como chegou (ela não reenvia), atualiza a situação dos pedidos
 * do site com a mesma OS ou o mesmo pedido_id e o código de rastreio.
 */
export async function recordWebhook(raw: unknown, payload: WebhookPayload | null) {
  const db = getDatabase();
  const pedido = payload ? safeId(payload.pedido_id) : null;
  await db.query('INSERT INTO zangraf_sax_webhooks(pedido_id,os,situacao,localizador,payload) VALUES($1,$2,$3,$4,$5)', [
    pedido, payload?.os === null || payload?.os === undefined ? null : String(payload.os).slice(0, 30),
    payload?.situacao ?? null, payload?.localizador ?? null, JSON.stringify(raw ?? null),
  ]);
  if (!payload) return 0;
  const os = osNumber(payload.os);
  const matches = await db.query('SELECT id FROM zangraf_orders WHERE ($1 IS NOT NULL AND sax_os=$1) OR ($2 IS NOT NULL AND sax_pedido_id=$2)', [os, pedido]);
  const status = productionStatusFrom(payload.situacao);
  // Cada pedido à parte: uma falha não impede os outros nem a resposta 200 (a produção não reenvia).
  for (const {id} of matches.rows) {
    try {
      await db.query('UPDATE zangraf_orders SET sax_status=$2,sax_pedido_id=COALESCE(sax_pedido_id,$3),sax_synced_at=now() WHERE id=$1', [id, payload.situacao, pedido]);
      if (status) await setProductionStatus(db, String(id), status, {source: 'producao', detail: `Aviso da produção: ${payload.situacao}`, localizador: payload.localizador});
    } catch (error) {
      await logSax('webhook.pedido', String(id), false, null, (error as Error).message);
    }
  }
  const note = matches.rowCount ? (status ? '' : ' (situação desconhecida: só o texto foi guardado)') : ' (nenhum pedido do site correspondente)';
  await logSax('webhook', os ? `OS ${os}` : `pedido ${payload.pedido_id}`, true, 200, `${payload.situacao}${note}`);
  return matches.rowCount ?? 0;
}
