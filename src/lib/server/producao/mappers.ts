/**
 * Conversões puras entre os dados do site e a API da produção (sem rede, sem banco).
 * Testadas em tests/producao.cjs.
 */
import type {ClienteBody, ClienteSax, Dimensoes, DiagramacaoBody, OsBody, WebhookPayload} from './types';
import {capaSlotFor, laminaSlotFor, type SaxSlot, type SaxTipo} from '../../sax-codes.mjs';

export class MapperError extends Error {
  constructor(message: string, public missing: string[] = []) { super(message); this.name = 'MapperError'; }
}

// ---------- Documentos ----------
export const onlyDigits = (value: unknown) => typeof value === 'string' || typeof value === 'number' ? String(value).replace(/\D/g, '') : '';
export const formatCpf = (value: string) => onlyDigits(value).replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4');
/** CPF/CNPJ só com letras maiúsculas e números (o CNPJ pode ter letras desde 2026). */
export const documentKey = (value: unknown) => typeof value === 'string' || typeof value === 'number' ? String(value).toUpperCase().replace(/[^0-9A-Z]/g, '') : '';
export const formatCnpj = (value: string) => documentKey(value).replace(/^(\w{2})(\w{3})(\w{3})(\w{4})(\d{2})$/, '$1.$2.$3/$4-$5');
export const formatCep = (value: string) => onlyDigits(value).replace(/^(\d{5})(\d{3})$/, '$1-$2');
/** Documento mascarado para listas: mostra só o miolo (CPF ***.456.789-** / CNPJ **.345.678/0001-**). */
export function maskDocument(value: string | null | undefined): string {
  const d = documentKey(value ?? '');
  if (d.length === 11) return `***.${d.slice(3, 6)}.${d.slice(6, 9)}-**`;
  if (d.length === 14) return `**.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-**`;
  return d ? '•••' : '';
}

// ---------- Cliente ----------
/** Contrato da tabela zangraf_customer_profiles (criada pelo cadastro de clientes). */
export type CustomerProfile = {
  user_id: string; kind: 'F' | 'J'; document: string; name: string | null; email: string | null; phone: string | null;
  cep: string | null; street: string | null; number: string | null; complement: string | null; district: string | null;
  city: string | null; state: string | null; certified_at: string | Date | null;
  sax_client_id?: number | null; sax_synced_at?: string | Date | null; sax_error?: string | null;
};

const plainName = (value: unknown) => String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/\s+/g, ' ').trim();

/** Termos para procurar o documento no SAX, que guarda CPF/CNPJ com pontos e traço. */
export const documentSearchTerms = (document: string) => {
  const d = documentKey(document);
  return [d.length === 14 ? formatCnpj(d) : formatCpf(d), d];
};

/**
 * Escolhe o cadastro do SAX que é mesmo do cliente. O CPF/CNPJ igual sempre vale; documento diferente nunca vale.
 * Sem documento no SAX, só vale se o nome veio do usuário da produção com o e-mail confirmado do cliente e é único:
 * nome parecido sozinho poderia ligar o pedido à pessoa errada.
 */
export function pickSaxCustomer(candidates: ClienteSax[], document: string, confirmedName?: string | null): ClienteSax | null {
  const doc = documentKey(document);
  const list = [...new Map(candidates.map(c => [c.codigo, c])).values()];
  const same = list.filter(c => doc && documentKey(c.cpf_cnpj ?? '') === doc);
  if (same.length) return same.find(c => c.ativo !== false && !c.bloqueado) ?? same.find(c => c.ativo !== false) ?? same[0];
  const name = plainName(confirmedName);
  const named = name ? list.filter(c => !onlyDigits(c.cpf_cnpj ?? '') && [c.nome, c.razao_social].some(n => plainName(n) === name)) : [];
  return named.length === 1 ? named[0] : null;
}

const FISICA_FIELDS: [keyof CustomerProfile, string][] = [
  ['name', 'nome'], ['email', 'e-mail'], ['phone', 'telefone'], ['street', 'endereço'], ['number', 'número'],
  ['district', 'bairro'], ['city', 'cidade'], ['state', 'estado'], ['cep', 'CEP'],
];

/** Perfil certificado → corpo do POST /cliente. PJ manda só o CNPJ; PF manda todos os dados. */
export function profileToClienteBody(profile: CustomerProfile): ClienteBody {
  if (!profile.certified_at) throw new MapperError('Só clientes com cadastro certificado podem ser enviados ao SAX.');
  const doc = documentKey(profile.document);
  if (profile.kind === 'J') {
    if (doc.length !== 14) throw new MapperError('CNPJ inválido no cadastro do cliente.', ['CNPJ']);
    return {cnpj: formatCnpj(doc)};
  }
  if (profile.kind !== 'F') throw new MapperError('Tipo de cadastro desconhecido (use F ou J).');
  if (!/^\d{11}$/.test(doc)) throw new MapperError('CPF inválido no cadastro do cliente.', ['CPF']);
  const missing = FISICA_FIELDS.filter(([key]) => !String(profile[key] ?? '').trim()).map(([, label]) => label);
  if (onlyDigits(profile.cep).length !== 8 && !missing.includes('CEP')) missing.push('CEP');
  if (missing.length) throw new MapperError('Complete o cadastro do cliente: ' + missing.join(', ') + '.', missing);
  const text = (value: string | null, max: number) => String(value ?? '').trim().slice(0, max);
  return {
    cnpj: formatCpf(doc), tipo: 'F',
    nome: text(profile.name, 100), email: text(profile.email, 120), telefone: text(profile.phone, 30),
    endereco: text(profile.street, 120), numero: text(profile.number, 20),
    ...(profile.complement?.trim() ? {complemento: text(profile.complement, 60)} : {}),
    bairro: text(profile.district, 80), cidade: text(profile.city, 80), estado: text(profile.state, 2).toUpperCase(),
    cep: formatCep(profile.cep ?? ''),
  };
}

// ---------- Mapa de produtos ----------
/**
 * Um produto do site ↔ códigos do SAX. A chave é o id do produto do site; opcionalmente
 * `<id>@<gramatura>` (ex.: album-30x30-antirrisco@800 g) para usar outra lâmina naquela gramatura.
 * laminaQuantidade: 'por_lamina' = lâminas × álbuns (padrão); 'por_album' = 1 por álbum (a validar com a produção).
 */
export type ProductMap = {
  siteProductId: string; laminaCodigo: number | null; capaCodigo: number | null; estojoCodigo: number | null; laminaQuantidade?: 'por_lamina' | 'por_album';
  /** Códigos por espaço (zangraf_sax_product_codes): lâmina, capa por faixa de lâminas, componentes de estojo/acessório. */
  tipo?: SaxTipo; slots?: SaxSlot[];
};

export function resolveProductMap(maps: ProductMap[], productId: string, stock?: string | null): ProductMap | undefined {
  return (stock ? maps.find(m => m.siteProductId === `${productId}@${stock}`) : undefined) ?? maps.find(m => m.siteProductId === productId);
}

// ---------- Pedido → OS ----------
export type SiteOrderItem = {
  id?: string; productId?: string; quantity?: number;
  product?: {id?: string; name?: string; kind?: string};
  configuration?: {size?: string; sheets?: string; cover?: string; finish?: string; stock?: string};
  productionModel?: {sheets?: number; stock?: string; name?: string} | null;
};
export type SiteOrder = {id: string; items: SiteOrderItem[]; notes?: string | null; customerName?: string | null};

const isAlbumKind = (kind?: string) => !kind || kind === 'album' || kind === 'kit';
export function itemSheets(item: SiteOrderItem): number {
  const fromModel = item.productionModel?.sheets;
  if (Number.isInteger(fromModel) && (fromModel as number) > 0) return fromModel as number;
  const parsed = Number.parseInt(String(item.configuration?.sheets ?? ''), 10);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : 0;
}

/**
 * Pedido do site → corpo do POST /os. A chave_integracao é o id do pedido: reenviar não cria outra OS.
 * Cada álbum vira lâmina (quantidade de lâminas × álbuns) + capa (1 por álbum) + estojo opcional.
 */
/** Código SAX da lâmina de um item (pela gramatura e acabamento escolhidos), ou null. */
export function laminaCodeFor(maps: ProductMap[], item: SiteOrderItem): number | null {
  const stock = item.configuration?.stock ?? item.productionModel?.stock ?? null;
  const map = resolveProductMap(maps, item.productId ?? item.product?.id ?? '', stock);
  if (!map) return null;
  // Estojo/acessório (ex.: bolacha de foto única): o arquivo vai com o código do próprio produto.
  if (map.slots?.length && (map.tipo === 'estojo' || map.tipo === 'acessorio')) return map.slots.find(slot => slot.parte === 'componente' && slot.codigo)?.codigo ?? null;
  if (map.slots?.length) return laminaSlotFor(map.slots, stock, item.configuration?.finish ?? null)?.codigo ?? null;
  return map.laminaCodigo ?? null;
}

export function orderToOsBody(order: SiteOrder, maps: ProductMap[], saxClientId: number): OsBody {
  if (!Number.isInteger(saxClientId) || saxClientId <= 0) throw new MapperError('Escolha o cliente do SAX para gerar a OS.');
  if (!/^[0-9a-f-]{36}$/i.test(order.id)) throw new MapperError('Identificador do pedido inválido.');
  if (!Array.isArray(order.items) || !order.items.length) throw new MapperError('O pedido não tem itens.');
  const totals = new Map<number, number>();
  const add = (codigo: number | null | undefined, quantidade: number) => {
    if (!codigo || quantidade <= 0) return;
    totals.set(codigo, (totals.get(codigo) ?? 0) + quantidade);
  };
  const unmapped: string[] = [];
  const blanks: string[] = [];
  const lines: string[] = [];
  for (const item of order.items) {
    const productId = item.productId ?? item.product?.id ?? '';
    const name = item.product?.name ?? productId ?? 'Produto';
    const quantity = Number.isInteger(item.quantity) && (item.quantity as number) > 0 ? item.quantity as number : 1;
    const stock = item.configuration?.stock ?? item.productionModel?.stock ?? null;
    const map = resolveProductMap(maps, productId, stock);
    if (!map) { unmapped.push(name); continue; }
    if (map.slots?.length) {
      // Códigos por espaço: lâmina única, capa pela faixa de lâminas, componentes de estojo/acessório.
      const missing = (label: string) => blanks.push(`${name} (${label})`);
      if (map.tipo === 'estojo' || map.tipo === 'acessorio') {
        for (const slot of map.slots.filter(s => s.parte === 'componente')) {
          if (slot.codigo) add(slot.codigo, quantity); else missing(slot.rotulo);
        }
        lines.push(`${quantity}x ${name}`);
        continue;
      }
      const sheets = itemSheets(item);
      if (!sheets && map.laminaQuantidade !== 'por_album') throw new MapperError(`Não foi possível saber a quantidade de lâminas de “${name}”.`);
      const finish = item.configuration?.finish ?? null;
      const lamina = laminaSlotFor(map.slots, stock, finish);
      if (map.slots.some(s => s.parte === 'lamina' && s.gramatura) && !lamina) throw new MapperError(`Escolha a gramatura e o acabamento de “${name}” (as lâminas têm um código para cada combinação).`);
      if (lamina?.codigo) add(lamina.codigo, map.laminaQuantidade === 'por_album' ? quantity : sheets * quantity); else missing('código da lâmina');
      const capa = capaSlotFor(map.slots, sheets, stock);
      if (capa?.codigo) add(capa.codigo, quantity);
      else if (map.slots.some(s => s.parte === 'capa')) missing(capa ? capa.rotulo : `capa para ${sheets} lâminas`);
      // Kit: o estojo (componente) vai junto, um por kit.
      for (const slot of map.slots.filter(s => s.parte === 'componente')) {
        if (slot.codigo) add(slot.codigo, quantity); else missing(slot.rotulo);
      }
      lines.push(`${quantity}x ${name}${sheets ? ` (${sheets} lâminas)` : ''}${item.configuration?.cover ? ' · ' + item.configuration.cover : ''}${stock ? ' · ' + stock : ''}`);
      continue;
    }
    if (!map.laminaCodigo) { unmapped.push(name); continue; }
    if (isAlbumKind(item.product?.kind)) {
      const sheets = itemSheets(item);
      if (!sheets && map.laminaQuantidade !== 'por_album') throw new MapperError(`Não foi possível saber a quantidade de lâminas de “${name}”.`);
      add(map.laminaCodigo, map.laminaQuantidade === 'por_album' ? quantity : sheets * quantity);
      add(map.capaCodigo, quantity);
      add(map.estojoCodigo, quantity);
      lines.push(`${quantity}x ${name}${sheets ? ` (${sheets} lâminas)` : ''}${item.configuration?.cover ? ' · ' + item.configuration.cover : ''}${stock ? ' · ' + stock : ''}`);
    } else {
      add(map.laminaCodigo, quantity);
      add(map.estojoCodigo, quantity);
      lines.push(`${quantity}x ${name}`);
    }
  }
  if (unmapped.length) throw new MapperError('Associe estes produtos aos códigos do SAX na aba Produção: ' + [...new Set(unmapped)].join(', ') + '.', unmapped);
  if (blanks.length) throw new MapperError('Faltam códigos do SAX (preencha no produto, em Códigos SAX): ' + [...new Set(blanks)].join(', ') + '.', blanks);
  const notes = order.notes?.trim() ? ' | Obs. do cliente: ' + order.notes.trim().replace(/\s+/g, ' ') : '';
  return {
    cliente: saxClientId,
    contrato: `SITE-${order.id.slice(0, 8).toUpperCase()}`,
    observacoes: (`Pedido do site ${order.id.slice(0, 8)}: ` + lines.join('; ') + notes).slice(0, 1000),
    produtos: [...totals].map(([codigo, quantidade]) => ({codigo, quantidade})),
    chave_integracao: order.id,
  };
}

// ---------- Conferência de medidas ----------
export type SiteSpec = {widthMm: number; heightMm: number; bleedMm: number};
export type DimensionCheck = {ok: boolean; issues: string[]; site: string; sax: string};
const mm = (value: number) => `${Math.round(value * 10) / 10} mm`;
const pair = (w: number, h: number) => `${mm(w)} × ${mm(h)}`;

/** Compara a medida final (e a total com sangria) do site com a do produto do SAX. Tolerância em mm. */
export function compareDimensions(site: SiteSpec, sax: Dimensoes | null | undefined, tolerance = 1): DimensionCheck {
  const siteLabel = pair(site.widthMm, site.heightMm);
  if (!sax) return {ok: false, issues: ['O produto do SAX está sem dimensão cadastrada.'], site: siteLabel, sax: '—'};
  const issues: string[] = [];
  const near = (a: number, b: number) => Math.abs(a - b) <= tolerance;
  const saxLabel = pair(sax.largura, sax.altura);
  // O SAX manda: sem sangria separada, a medida dele já é a do arquivo inteiro (final + sangria do site).
  const {superior, inferior, esquerda, direita} = sax.sangria;
  if (site.bleedMm > 0 && !superior && !inferior && !esquerda && !direita) {
    const totalW = site.widthMm + site.bleedMm * 2, totalH = site.heightMm + site.bleedMm * 2;
    if (near(totalW, sax.largura) && near(totalH, sax.altura)) return {ok: true, issues: [], site: `${pair(totalW, totalH)} com sangria`, sax: saxLabel};
  }
  if (!near(site.widthMm, sax.largura) || !near(site.heightMm, sax.altura)) {
    if (near(site.widthMm, sax.altura) && near(site.heightMm, sax.largura)) issues.push(`Orientação invertida: site ${siteLabel}, SAX ${saxLabel}.`);
    else issues.push(`Medida final diferente: site ${siteLabel}, SAX ${saxLabel}.`);
  }
  const siteTotalW = site.widthMm + site.bleedMm * 2, siteTotalH = site.heightMm + site.bleedMm * 2;
  if (!issues.length && (!near(siteTotalW, sax.largura_total) || !near(siteTotalH, sax.altura_total)))
    issues.push(`Sangria diferente: com sangria o site tem ${pair(siteTotalW, siteTotalH)}, o SAX ${pair(sax.largura_total, sax.altura_total)}.`);
  return {ok: !issues.length, issues, site: siteLabel, sax: saxLabel};
}

/** Modelo de impressão do site (diagramador) reduzido ao que a conferência precisa. */
export type SiteModelLike = {name?: string; insideMode?: 'page' | 'spread'; coverMode?: string; variants: {sheets: number; stock?: string; page: SiteSpec; front: SiteSpec}[]};

/** Lâmina impressa: em modelos de lâmina aberta (spread) a largura é a de duas páginas. */
export function siteLaminaSpecs(model: SiteModelLike): SiteSpec[] {
  const seen = new Map<string, SiteSpec>();
  for (const v of model.variants) {
    const spec = {widthMm: v.page.widthMm * (model.insideMode === 'spread' ? 2 : 1), heightMm: v.page.heightMm, bleedMm: v.page.bleedMm};
    seen.set(`${spec.widthMm}x${spec.heightMm}x${spec.bleedMm}`, spec);
  }
  return [...seen.values()];
}
/** Capa: a largura muda com a lombada (quantidade de lâminas); devolvemos todas as variações. */
export function siteCapaSpecs(model: SiteModelLike): SiteSpec[] {
  if (model.coverMode === 'none') return [];
  const seen = new Map<string, SiteSpec>();
  for (const v of model.variants) seen.set(`${v.front.widthMm}x${v.front.heightMm}x${v.front.bleedMm}`, {widthMm: v.front.widthMm, heightMm: v.front.heightMm, bleedMm: v.front.bleedMm});
  return [...seen.values()];
}

/** Confere um produto do SAX contra todas as medidas do site: basta uma bater (ex.: capa com a lombada de 10 lâminas). */
export function checkAgainstAny(specs: SiteSpec[], sax: Dimensoes | null | undefined, tolerance = 1): DimensionCheck {
  if (!specs.length) return {ok: false, issues: ['O site não tem modelo de impressão para este produto.'], site: '—', sax: sax ? pair(sax.largura, sax.altura) : '—'};
  const checks = specs.map(spec => compareDimensions(spec, sax, tolerance));
  const match = checks.find(c => c.ok);
  if (match) return {...match, site: specs.length > 1 ? `${match.site} (1 de ${specs.length} variações)` : match.site};
  // Sem sangria do lado do SAX, conferimos só a medida final.
  const finalOnly = checks.find(c => c.issues.every(i => i.startsWith('Sangria')));
  return finalOnly ?? checks[0];
}

// ---------- Diagramação (esqueleto) ----------
/**
 * Projeto do álbum → corpo do POST /diagramacao/<id_item>.
 * ATENÇÃO — a validar com a equipe da produção: a documentação só mostra `versao`, `nome`, `fotos`,
 * `paginas` e `medidas.capa`; o formato de cada foto/página e do `modelo` abaixo é uma proposta.
 * As fotos são identificadas pelo SHA-256 do arquivo (mesmo nome usado no FTP).
 */
export type ProjectLike = {
  name: string;
  spreads: {layout: string; frames?: {x: number; y: number; w: number; h: number}[]; slots: {photoId: string | null; x: number; y: number; zoom?: number}[]; background?: string; texts?: unknown[]}[];
  cover?: {color?: string; photo?: {photoId: string | null; x: number; y: number; zoom?: number}; texts?: unknown[]} | null;
};
export function projectToDiagramacao(input: {
  project: ProjectLike; rectangles: (spread: ProjectLike['spreads'][number]) => {x: number; y: number; w: number; h: number}[];
  photoHashes: Record<string, string>; capaItemId: number; pasta: string; aprovacao?: 'manual' | 'automatica'; finalizar?: boolean;
  modelo: {lamina: SiteSpec & {dpi?: number}; capa?: (SiteSpec & {dpi?: number}) | null; insideMode?: 'page' | 'spread'};
}): DiagramacaoBody {
  const pasta = input.pasta.trim();
  if (!pasta || pasta.length > 80 || /[\\/:*?"<>|]/.test(pasta) || pasta.startsWith('.')) throw new MapperError('Nome da pasta do álbum inválido.');
  const hash = (photoId: string | null) => {
    if (!photoId) return null;
    const code = input.photoHashes[photoId];
    if (!code || !/^[0-9a-f]{64}$/i.test(code)) throw new MapperError('Foto usada sem código SHA-256: envie as fotos antes de diagramar.');
    return code.toLowerCase();
  };
  const used = new Set<string>();
  const paginas = input.project.spreads.map((spread, index) => ({
    indice: index + 1,
    layout: spread.layout,
    fundo: spread.background ?? null,
    quadros: input.rectangles(spread).map((rect, i) => {
      const slot = spread.slots[i];
      const foto = hash(slot?.photoId ?? null);
      if (foto) used.add(foto);
      return {x: rect.x, y: rect.y, largura: rect.w, altura: rect.h, foto, foco_x: slot?.x ?? 50, foco_y: slot?.y ?? 50, zoom: slot?.zoom ?? 1};
    }),
    textos: spread.texts ?? [],
  }));
  const capaFoto = hash(input.project.cover?.photo?.photoId ?? null);
  if (capaFoto) used.add(capaFoto);
  return {
    pasta, aprovacao: input.aprovacao ?? 'manual', finalizar: input.finalizar ?? true,
    projeto: {
      versao: 2, nome: input.project.name.slice(0, 120),
      fotos: [...used].map(codigo => ({codigo, arquivo: `${codigo}.jpg`})),
      paginas,
      capa: {cor: input.project.cover?.color ?? null, foto: capaFoto, textos: input.project.cover?.texts ?? []},
      medidas: {capa: {tipo: 'P', id: input.capaItemId}},
    },
    modelo: {
      unidade: 'mm', disposicao: input.modelo.insideMode === 'spread' ? 'lamina_aberta' : 'pagina',
      lamina: {largura: input.modelo.lamina.widthMm, altura: input.modelo.lamina.heightMm, sangria: input.modelo.lamina.bleedMm, dpi: input.modelo.lamina.dpi ?? 300},
      ...(input.modelo.capa ? {capa: {largura: input.modelo.capa.widthMm, altura: input.modelo.capa.heightMm, sangria: input.modelo.capa.bleedMm, dpi: input.modelo.capa.dpi ?? 300}} : {}),
    },
  };
}

// ---------- Webhook ----------
export function parseWebhookPayload(raw: unknown): WebhookPayload | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const data = raw as Record<string, unknown>;
  const situacao = typeof data.situacao === 'string' ? data.situacao.trim().slice(0, 80) : '';
  const pedido = Number(data.pedido_id);
  if (!situacao || !Number.isFinite(pedido)) return null;
  return {
    pedido_id: pedido, cliente_id: Number(data.cliente_id) || 0,
    nome_cliente: typeof data.nome_cliente === 'string' ? data.nome_cliente.slice(0, 200) : '',
    situacao, localizador: typeof data.localizador === 'string' ? data.localizador.slice(0, 80) : null,
    os: typeof data.os === 'string' || typeof data.os === 'number' ? data.os : null,
  };
}
/** O webhook manda "os" como texto (ex.: "126800"); formatos com letras ("OS-2024-001") ficam sem número. */
export function osNumber(value: unknown): number | null {
  const text = typeof value === 'number' ? String(value) : typeof value === 'string' ? value.trim() : '';
  if (!/^\d{1,9}$/.test(text)) return null;
  const n = Number(text);
  return n > 0 ? n : null;
}
