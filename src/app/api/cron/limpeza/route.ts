import {cronAuthorized} from '@/lib/server/cron-auth';
import {cleanupEnabled, cleanupFiles} from '@/lib/server/file-cleanup';
import {storageConfigured} from '@/lib/server/storage';
import {pruneLimits} from '@/lib/server/rate-limit';

export const maxDuration = 300;
export const dynamic = 'force-dynamic';

/** Limpeza diária dos JPGs de pedidos abandonados (docs/R2-E-CRON.md). ?simular=1 só conta. */
export async function GET(request: Request) {
  if (!cronAuthorized(request)) return Response.json({message: 'Não autorizado.'}, {status: 401});
  const simulate = new URL(request.url).searchParams.get('simular') === '1';
  if (!simulate) await pruneLimits().catch(error => console.error('Limpeza dos limites de tentativas:', (error as Error).message));
  if (!storageConfigured() || (!simulate && !cleanupEnabled(process.env))) return Response.json({skipped: true});
  try { return Response.json(await cleanupFiles({simulate}), {headers: {'Cache-Control': 'no-store'}}); }
  catch (error) {
    console.error('Limpeza de arquivos:', (error as Error).message);
    return Response.json({message: 'A limpeza não terminou.'}, {status: 500});
  }
}
