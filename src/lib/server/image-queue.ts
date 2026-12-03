import 'server-only';

/** Fila simples: no máximo `limit` tarefas ao mesmo tempo; as outras esperam a vez. */
export function createQueue(limit: number) {
  let active = 0;
  const waiting: (() => void)[] = [];
  return async function run<T>(task: () => Promise<T>): Promise<T> {
    if (active >= limit) await new Promise<void>(resolve => waiting.push(resolve));
    else active++;
    try { return await task(); }
    finally { const next = waiting.shift(); if (next) next(); else active--; }
  };
}

/** Conferência dos JPGs dos clientes (até 40 MB cada na memória). */
export const verifyQueue = createQueue(8);
/** Prévias do admin: abrem a imagem inteira na memória. */
export const previewQueue = createQueue(2);
