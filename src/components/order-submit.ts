'use client';
import {usesDiagrammer, usesSinglePhoto, products} from '@/lib/products';
import {readCart, writeCart, type CartItem} from '@/lib/cart';
import {productPrice} from '@/lib/pricing';
import {loadProject, singlePhotoSpec, type LayoutProject} from '@/lib/layout-projects';
import {coverPageIndices} from '@/lib/cover-production';
import {MAX_FILE_BYTES, MAX_FILE_MB} from '@/lib/file-limits';
import {expectedPrintFiles} from '@/lib/order-rules';
import {PERSONALIZED_NOTICE_VERSION} from '@/lib/personalized-notice';
import {printFitsThisDevice, printWarnings, renderPrintJpeg} from './diagrammer-export';

export type PaymentMethod = 'pix' | 'card' | 'debit';
export type OrderDelivery = {name: string; cep: string; address: string; number: string; complement?: string; district?: string; city: string; state?: string; notes: string};
type OrderFile = {id: string; item_key: string; filename: string; pathname: string; verified: boolean | number; uploaded?: boolean | number};
type PreparedOrder = {orderId: string; status: string; files: OrderFile[]};

async function post<T>(path: string, body: unknown): Promise<T> {
  const response = await fetch(path, {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body)});
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.message || 'Não foi possível concluir o envio. Tente novamente.');
  return result;
}

/** Pede um link temporário ao site e envia o JPG direto ao armazenamento (3 tentativas). */
async function sendFile(fileId: string, blob: Blob) {
  const {url, headers} = await post<{url: string; headers: Record<string, string>}>('/api/arquivos/upload', {fileId, size: blob.size});
  for (let attempt = 1; ; attempt++) {
    const response = await fetch(url, {method: 'PUT', headers, body: blob}).catch(() => null);
    // 412: o arquivo já chegou numa tentativa anterior; a conferência decide se ele vale.
    if (response?.ok || response?.status === 412) return;
    if (attempt === 3 || (response && response.status < 500 && response.status !== 429)) throw new Error('Não foi possível enviar o arquivo. Tente novamente.');
    await new Promise(resolve => setTimeout(resolve, attempt * 1500));
  }
}

/** Envios ao mesmo tempo: enquanto até 3 JPGs sobem, o próximo já está sendo gerado. */
const PARALLEL_UPLOADS = 3;

/**
 * Gera e envia os JPGs que faltam. A geração é uma por vez (cada uma ocupa muita memória);
 * o envio e a conferência rodam em paralelo com a geração dos próximos.
 */
async function sendOrderFiles(files: OrderFile[], snapshots: Map<string, LayoutProject>, onProgress: (text: string) => void) {
  const total = files.length;
  let done = files.filter(file => file.verified).length;
  const report = () => onProgress(`Enviando os arquivos: ${done} de ${total} prontos…`);
  const finished = () => { done++; report(); };
  // Arquivo que já chegou num envio interrompido (só esses precisam ser conferidos antes).
  const pending: OrderFile[] = [];
  await Promise.all(files.filter(file => !file.verified).map(async file => {
    if (file.uploaded) { try { await post('/api/arquivos/verificar', {fileId: file.id}); finished(); return; } catch { /* segue com o envio */ } }
    pending.push(file);
  }));
  pending.sort((a, b) => files.indexOf(a) - files.indexOf(b));
  report();
  const active = new Set<Promise<void>>();
  let failure: unknown = null;
  for (const file of pending) {
    while (active.size >= PARALLEL_UPLOADS) await Promise.race(active);
    if (failure) break;
    const project = snapshots.get(file.item_key); if (!project) throw new Error('O projeto deste arquivo não está disponível neste navegador.');
    const blob = await renderOrderFile(project, file);
    const task: Promise<void> = (async () => {
      try { await sendFile(file.id, blob); }
      catch { await post('/api/arquivos/verificar', {fileId: file.id}); finished(); return; }
      await post('/api/arquivos/verificar', {fileId: file.id});
      finished();
    })().catch(error => { failure ??= error; }).finally(() => { active.delete(task); });
    active.add(task);
  }
  await Promise.all(active);
  if (failure) throw failure;
}

/** Gera o JPG de impressão de um arquivo do pedido. */
async function renderOrderFile(project: LayoutProject, file: OrderFile) {
  const filename = file.filename.replace(/^Capa\//, '');
  const page = /^(pagina|lamina)-(\d+)\.jpg$/.exec(filename);
  const numbered = /^(Lâminas|Páginas)\/(\d+)\.jpg$/.exec(filename);
  if (!page && !numbered && !['capa-inteira.jpg', 'capa-frente.jpg', 'capa-verso.jpg'].includes(filename)) throw new Error('A lista de arquivos do pedido está inválida.');
  const kind = ['capa-inteira.jpg', 'capa-frente.jpg'].includes(filename) ? 'cover-front' : filename === 'capa-verso.jpg' ? 'cover-back' : page?.[1] === 'lamina' || numbered?.[1] === 'Lâminas' ? 'spread' : 'page';
  const blob = await renderPrintJpeg(project, kind, page ? Number(page[2]) - 1 : numbered ? Number(numbered[2]) - 1 : 0);
  if (blob.size > MAX_FILE_BYTES) throw new Error(`${file.filename} ultrapassa ${MAX_FILE_MB} MB. Seu projeto está salvo. Fale com a equipe para combinar o envio deste álbum.`);
  return blob;
}

export type SubmitResult = {status: 'warnings'; warnings: string[]} | {status: 'sent'; orderId: string};

/**
 * Envia o pedido: confere os álbuns, cria o pedido, gera e envia os JPGs de impressão
 * e confirma o envio. Pode ser chamado de novo para retomar um envio interrompido.
 * Devolve os avisos de impressão encontrados se ainda não tiverem sido aprovados.
 */
export async function submitOrder({items, phone, notes, delivery, shipping, paymentMethod, noticeAccepted, layoutApproved, approvedWarnings, onProgress, onOrderId}: {
  items: CartItem[]; phone: string; notes: string; delivery: OrderDelivery; paymentMethod: PaymentMethod;
  /** Frete escolhido na entrega (código e preço vistos); sem ele, o frete fica a confirmar. */ shipping?: {code: string; priceCents: number};
  /** Caixa do aviso de personalizado. */ noticeAccepted: boolean; /** Caixa "revisei e autorizo". */ layoutApproved: boolean;
  /** Avisos que a pessoa já viu e aprovou. */ approvedWarnings: string[];
  onProgress: (text: string) => void; onOrderId?: (id: string) => void;
}): Promise<SubmitResult> {
  onProgress('Preparando seu pedido…');
  const snapshots = new Map<string, LayoutProject>(); const warnings: string[] = []; const requestItems = [];
  for (const item of items) {
    const product = item.product || products.find(p => p.id === item.productId);
    if (!product || productPrice(product, item.configuration) === null) throw new Error('Há produtos ilustrativos ou sem preço. A equipe precisa liberar esses modelos antes da venda.');
    const album = usesDiagrammer(product), single = usesSinglePhoto(product);
    let project: LayoutProject | undefined;
    if (album) {
      if (!item.layoutProjectId) throw new Error(`Personalize ${product.name} no diagramador antes de finalizar.`);
      project = await loadProject(item.layoutProjectId);
      if (!project || project.cartItemId !== item.id || project.productId !== item.productId) throw new Error(`Reabra ${product.name} pelo carrinho para confirmar a personalização.`);
      if (JSON.stringify(project.configuration) !== JSON.stringify(item.configuration)) throw new Error(`A configuração de ${product.name} mudou. Reabra o diagramador pelo carrinho.`);
      const expected = expectedPrintFiles(product, item.configuration, project.productionModel);
      if (expected.length !== project.spreads.length * (project.productionModel?.insideMode === 'spread' ? 1 : 2) + coverPageIndices(project.productionModel?.coverMode).length) throw new Error(`Confira a quantidade de páginas de ${product.name}.`);
      const size = product.printSizes?.find(entry => entry.label === item.configuration.size);
      const spec = size && single ? singlePhotoSpec(size, product.photoShape === 'round' ? 'round' : 'square') : size;
      if (!spec || !project.printSpec || (['widthMm', 'heightMm', 'bleedMm', 'dpi'] as const).some(key => spec[key] !== project!.printSpec![key]) || (single && project.printSpec.single !== (spec as {single?: string}).single)) throw new Error(`Confira o formato de ${product.name} no diagramador.`);
      if (single && !project.spreads[0]?.slots.some(slot => slot.photoId)) throw new Error(`Coloque sua foto em ${product.name} antes de finalizar.`);
      if (!printFitsThisDevice(project)) throw new Error(`${product.name} tem um formato grande demais para os arquivos serem gerados neste aparelho. Seu projeto está salvo: finalize a compra pelo computador ou fale com a equipe.`);
      warnings.push(...printWarnings(project).map(warning => `${product.name}: ${warning}`));
      snapshots.set(item.id, project);
    }
    requestItems.push({id: item.id, productId: item.productId, configuration: item.configuration, quantity: item.quantity, priceCents: productPrice(product, item.configuration), ...(project ? {layoutProjectId: project.id, layoutUpdatedAt: project.updatedAt, ...(project.productionModel && !single ? {printModel: {id: project.productionModel.id, variantId: project.productionModel.variantId, version: project.productionModel.version}} : {})} : {})});
  }
  if (warnings.length && JSON.stringify(warnings) !== JSON.stringify(approvedWarnings)) return {status: 'warnings', warnings};

  const payload = {items: requestItems, phone, notes, delivery, paymentMethod, ...(shipping ? {shipping} : {})};
  const signature = await payloadSignature(JSON.stringify(payload));
  const key = 'zangraf-order-' + signature;
  let requestKey = sessionStorage.getItem(key);
  if (!requestKey) { requestKey = crypto.randomUUID(); sessionStorage.setItem(key, requestKey); }
  const order = await post<PreparedOrder>('/api/checkout', {...payload, requestKey, layoutApproved, personalizedNotice: {accepted: noticeAccepted, version: PERSONALIZED_NOTICE_VERSION}});
  onOrderId?.(order.orderId);
  if (order.status === 'cancelled') throw new Error('Esse pedido foi cancelado. Entre em contato com a equipe.');
  if (order.status === 'draft') await sendOrderFiles(order.files, snapshots, onProgress);
  onProgress('Confirmando o pedido…');
  await post('/api/pedidos/enviar', {orderId: order.orderId});
  try { const sent = new Set(items.map(item => item.id)); writeCart(readCart().filter(item => !sent.has(item.id))); } catch { /* o pedido recebido continua válido */ }
  return {status: 'sent', orderId: order.orderId};
}

/**
 * Assinatura do pedido, só para reconhecer um reenvio no mesmo navegador (chave do sessionStorage).
 * crypto.subtle só existe em endereço seguro (https ou o próprio computador); aberto pelo IP da rede ele falta,
 * e aí vale um resumo simples (FNV-1a de 64 bits em duas metades), que basta para esse uso.
 */
async function payloadSignature(text: string): Promise<string> {
  if (globalThis.crypto?.subtle) {
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
    return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
  }
  let a = 0x811c9dc5, b = 0x01000193 ^ text.length;
  for (let index = 0; index < text.length; index++) {
    const code = text.charCodeAt(index);
    a = Math.imul(a ^ code, 0x01000193) >>> 0;
    b = Math.imul(b ^ code, 0x5bd1e995) >>> 0;
  }
  return 'f' + a.toString(16).padStart(8, '0') + b.toString(16).padStart(8, '0');
}
