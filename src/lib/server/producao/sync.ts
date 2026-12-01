import 'server-only';
import {getDatabase} from '../db';
import {getPrintModels} from '../diagrammer-models';
import {producao, ProducaoError, getProducaoConfig} from './client';
import {
  checkAgainstAny, MapperError, maskDocument, onlyDigits, orderToOsBody, osNumber, profileToClienteBody, siteCapaSpecs, siteLaminaSpecs,
  type CustomerProfile, type DimensionCheck, type ProductMap, type SiteModelLike, type SiteOrderItem,
} from './mappers';
import type {ProdutoSaxDetalhe, WebhookPayload} from './types';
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
  const digits = onlyDigits(q);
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

/**
 * Envia o cliente certificado ao SAX (POST /cliente) e guarda o código em sax_client_id.
 * Antes de cadastrar, procura o CPF/CNPJ no SAX (GET /clientes) para não duplicar o cadastro.
 */
export async function sendCustomer(userId: string): Promise<{saxClientId: number; nome: string; existente: boolean}> {
  const profile = await loadProfile(userId);
  if (!profile) throw new SyncError('Este cliente ainda não preencheu o cadastro completo.', 409);
  if (!getProducaoConfig()) throw new SyncError('Produção não conectada.', 503);
  const db = getDatabase();
  try {
    return await withLog('cliente.enviar', userId, async () => {
      const body = profileToClienteBody(profile);
      const doc = onlyDigits(profile.document);
      const found = (await producao.buscarClientes(doc)).find(c => onlyDigits(c.cpf_cnpj ?? '') === doc);
      const result = found ? {id: found.codigo, nome: found.nome, existente: true} : {...await producao.cadastrarCliente(body), existente: false};
      if (!Number.isInteger(result.id) || result.id <= 0) throw new SyncError('A produção não devolveu o código do cliente.', 502);
      await db.query('UPDATE zangraf_customer_profiles SET sax_client_id=$2,sax_synced_at=now(),sax_error=NULL,updated_at=now() WHERE user_id=$1', [userId, result.id]);
      return {saxClientId: result.id, nome: result.nome, existente: result.existente};
    }, r => `${r.existente ? 'Já existia' : 'Cadastrado'} no SAX como #${r.saxClientId}`);
  } catch (error) {
    await db.query('UPDATE zangraf_customer_profiles SET sax_error=$2,updated_at=now() WHERE user_id=$1', [userId, errorInfo(error).message]).catch(() => undefined);
    throw error;
  }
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
  if (!/^[-a-zA-Z0-9]{1,100}$/.test(siteProductId)) throw new SyncError('Produto do site inválido.');
  const found = await getDatabase().query('SELECT data FROM zangraf_products WHERE id=$1', [siteProductId]);
  if (!found.rowCount) throw new SyncError('Produto do site não encontrado.', 404);
  return found.rows[0].data;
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
      await client.query('INSERT INTO zangraf_sax_product_codes(site_product_id,parte,ordem,rotulo,laminas_de,laminas_ate,codigo) VALUES($1,$2,$3,$4,$5,$6,$7)',
        [siteProductId, slot.parte, slot.ordem, slot.rotulo, slot.laminasDe, slot.laminasAte, slot.codigo]);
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
    const regra = defaultCapaRegra(row.data);
    await saveProductCodes(String(row.id), {capaRegra: regra, slots: defaultSlots(row.data, regra)});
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
export type OrderSaxInfo = {id: string; sax_os: number | null; sax_pedido_id: number | null; sax_status: string | null; sax_synced_at: string | null; sax_error: string | null};

export async function ordersSaxInfo(limit = 100): Promise<Record<string, OrderSaxInfo>> {
  try {
    const result = await getDatabase().query('SELECT id,sax_os,sax_pedido_id,sax_status,sax_synced_at,sax_error FROM zangraf_orders ORDER BY created_at DESC LIMIT $1', [limit]);
    return Object.fromEntries(result.rows.map(row => [row.id, row as OrderSaxInfo]));
  } catch { return {}; }
}

/**
 * Gera a OS no SAX para um pedido do site (POST /os). Usa o id do pedido como chave_integracao:
 * repetir o envio devolve a mesma OS (repetida: true), nunca cria outra.
 * Cliente do SAX: o informado pela administração, senão o do cadastro certificado do cliente,
 * senão PRODUCAO_CLIENTE_PADRAO (útil com token zgf_, que é ligado a um único cliente).
 */
export async function sendOrder(orderId: string, saxClientId?: number | null) {
  if (!/^[0-9a-f-]{36}$/i.test(orderId)) throw new SyncError('Pedido inválido.');
  if (!getProducaoConfig()) throw new SyncError('Produção não conectada.', 503);
  const db = getDatabase();
  const found = await db.query('SELECT id,status,items,shipping_address,user_id FROM zangraf_orders WHERE id=$1', [orderId]);
  if (!found.rowCount) throw new SyncError('Pedido não encontrado.', 404);
  const order = found.rows[0];
  if (order.status === 'cancelled') throw new SyncError('Pedido cancelado não gera OS.', 409);
  if (order.status === 'draft') throw new SyncError('Este pedido ainda está sendo enviado pelo cliente (arquivos pendentes).', 409);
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
      return {...data, httpStatus: status};
    }, r => `OS ${r.os}${r.repetida ? ' (já existia)' : ''} · total ${r.total_geral}`);
  } catch (error) {
    await db.query('UPDATE zangraf_orders SET sax_error=$2,sax_synced_at=now() WHERE id=$1', [orderId, errorInfo(error).message]).catch(() => undefined);
    throw error;
  }
}

// ---------------- Webhook ----------------
export async function recordWebhook(raw: unknown, payload: WebhookPayload | null) {
  const db = getDatabase();
  await db.query('INSERT INTO zangraf_sax_webhooks(payload) VALUES($1)', [JSON.stringify(raw ?? null)]);
  if (!payload) return 0;
  const os = osNumber(payload.os);
  const result = await db.query(
    'UPDATE zangraf_orders SET sax_status=$3,sax_pedido_id=COALESCE(sax_pedido_id,$2),sax_synced_at=now() WHERE ($1 IS NOT NULL AND sax_os=$1) OR sax_pedido_id=$2',
    [os, Math.trunc(payload.pedido_id), payload.situacao],
  );
  await logSax('webhook', os ? `OS ${os}` : `pedido ${payload.pedido_id}`, true, 200, `${payload.situacao}${result.rowCount ? '' : ' (nenhum pedido do site correspondente)'}`);
  return result.rowCount ?? 0;
}
