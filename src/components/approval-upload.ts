'use client';
/**
 * Envio das prévias de aprovação, fora do painel: fechar o painel (ou trocar de lâmina) não interrompe o envio,
 * e o progresso e o erro continuam visíveis quando o painel abre de novo. Só fechar a página interrompe:
 * nesse caso o navegador pergunta antes.
 */
import {projectPageIndices, projectSpec, type LayoutProject} from '@/lib/layout-projects';
import {coverSpineMm} from '@/lib/album-layouts';
import {pageLabel} from '@/lib/album-check';
import {MAX_PREVIEW_BYTES} from '@/lib/approval';
import {photoBoxes} from '@/lib/approval-photos';
import {renderPage} from './diagrammer-export';

export type UploadJob = {running: boolean; done: number; total: number; label: string; error: string};

const jobs = new Map<string, UploadJob>();
const listeners = new Set<() => void>();
const warnLeave = (event: BeforeUnloadEvent) => { event.preventDefault(); };

function update(projectId: string, patch: Partial<UploadJob>) {
  const next = {...(jobs.get(projectId) || {running: false, done: 0, total: 0, label: '', error: ''}), ...patch};
  jobs.set(projectId, next);
  const running = [...jobs.values()].some(job => job.running);
  if (running) window.addEventListener('beforeunload', warnLeave); else window.removeEventListener('beforeunload', warnLeave);
  listeners.forEach(listener => listener());
}

export const subscribeUploads = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
export const uploadJob = (projectId: string) => jobs.get(projectId) ?? null;
export const clearUploadError = (projectId: string) => { if (jobs.get(projectId)?.error) update(projectId, {error: ''}); };

async function call(url: string, init?: RequestInit) {
  const response = await fetch(url, init);
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.message || 'Não foi possível falar com o servidor. Tente novamente.');
  return data;
}
async function previewJpeg(canvas: HTMLCanvasElement) {
  for (const quality of [.84, .7, .55]) {
    const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/jpeg', quality));
    if (blob && blob.size <= MAX_PREVIEW_BYTES) return blob;
  }
  throw new Error('Não foi possível gerar uma prévia leve desta lâmina.');
}

/** Gera e envia uma versão nova (cria o link na primeira vez). Devolve true quando o cliente já pode ver. */
export async function uploadApproval(project: LayoutProject): Promise<boolean> {
  if (jobs.get(project.id)?.running) return false;
  const indices = projectPageIndices(project);
  update(project.id, {running: true, done: 0, total: indices.length, label: 'Preparando o envio…', error: ''});
  try {
    const created = await call('/api/aprovacao', {method: 'POST', headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({projectId: project.id, albumName: project.name, pages: indices.map(index => ({index, label: pageLabel(project, index), photos: photoBoxes(project, index), ...(index === -1 ? {spine: coverSpineMm(project) / projectSpec(project, -1).widthMm} : {})}))})});
    for (const [position, index] of indices.entries()) {
      const label = pageLabel(project, index);
      update(project.id, {done: position, label});
      let blob: Blob;
      try {
        const canvas = await renderPage(project, index);
        blob = await previewJpeg(canvas); canvas.width = 1; canvas.height = 1;
      } catch (error) { throw new Error(`${label}: ${(error as Error).message || 'não foi possível gerar a prévia.'}`); }
      // Uma falha de rede numa lâmina não perde o envio inteiro: tenta de novo até 2 vezes.
      for (let attempt = 0; ; attempt++) {
        try { await call(`/api/aprovacao/${created.id}/paginas/${position}`, {method: 'PUT', headers: {'Content-Type': 'image/jpeg'}, body: blob}); break; }
        catch (error) {
          if (attempt >= 2) throw new Error(`${label}: ${(error as Error).message}`);
          update(project.id, {label: `${label} · tentando de novo`});
          await new Promise(resolve => window.setTimeout(resolve, 1500 * (attempt + 1)));
        }
      }
    }
    update(project.id, {done: indices.length, label: 'Liberando o link…'});
    await call(`/api/aprovacao/${created.id}/publicar`, {method: 'POST'});
    update(project.id, {running: false, label: ''});
    return true;
  } catch (error) {
    update(project.id, {running: false, error: (error as Error).message || 'O envio parou. Tente de novo.'});
    return false;
  }
}
