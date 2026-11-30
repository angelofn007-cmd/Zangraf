import {createHash} from 'node:crypto';
import {AdminError, adminResponse, readAdminBody, requireAdmin} from '@/lib/server/admin-access';
import {producao} from '@/lib/server/producao/client';
import {producaoRouteError} from '@/lib/server/producao/admin-route';
import fontFiles from '@/lib/album-font-files.json';

const SHA = /^[0-9a-f]{64}$/i;

/**
 * Verifica quais fontes faltam no servidor da diagramação (identificadas pelo SHA-256 do arquivo).
 * Com {codigos} no corpo, confere esses; sem códigos, calcula o SHA-256 das fontes do diagramador
 * do site (src/lib/album-font-files.json, servidas em /fonts) e confere todas.
 */
export async function POST(request: Request) {
  try {
    await requireAdmin(request);
    const body = await readAdminBody(request);
    let families: {family: string; codigo: string}[] = [];
    if (Array.isArray(body.codigos)) {
      families = body.codigos.filter((c): c is string => typeof c === 'string' && SHA.test(c)).map(c => ({family: '', codigo: c.toLowerCase()}));
    } else {
      const origin = new URL(request.url).origin;
      families = (await Promise.all((fontFiles as {family: string; url: string}[]).map(async font => {
        try {
          const response = await fetch(new URL(font.url, origin), {cache: 'no-store', signal: AbortSignal.timeout(10_000)});
          if (!response.ok) return null;
          return {family: font.family, codigo: createHash('sha256').update(Buffer.from(await response.arrayBuffer())).digest('hex')};
        } catch { return null; }
      }))).filter((f): f is {family: string; codigo: string} => !!f);
    }
    if (!families.length) throw new AdminError('Nenhuma fonte para verificar.', 400);
    if (families.length > 500) throw new AdminError('Até 500 códigos por verificação.', 400);
    const result = await producao.verificarFontes([...new Set(families.map(f => f.codigo))]);
    const faltam = new Set((result.faltam ?? []).map(c => c.toLowerCase()));
    return adminResponse({verificadas: families.length, faltam: families.filter(f => faltam.has(f.codigo))});
  } catch (error) { return producaoRouteError(error); }
}
