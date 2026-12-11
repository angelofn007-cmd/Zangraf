import {cronAuthorized} from '@/lib/server/cron-auth';
import {cleanupEnabled, cleanupFiles} from '@/lib/server/file-cleanup';
import {storageConfigured} from '@/lib/server/storage';
import {pruneLimits} from '@/lib/server/rate-limit';
import {expireUnpaidOrders} from '@/lib/server/order-expiry';

export const maxDuration = 300;
export const dynamic = 'force-dynamic';

/** Limpeza diária: cancela pedidos não pagos em 7 dias e apaga os JPGs de pedidos abandonados (docs/R2-E-CRON.md). ?simular=1 só conta. */
export async function GET(request: Request) {
  if (!cronAuthorized(request)) return Response.json({message: 'Não autorizado.'}, {status: 401});
  const simulate = new URL(request.url).searchParams.get('simular') === '1';
  if (!simulate) await pruneLimits().catch(error => console.error('Limpeza dos limites de tentativas:', (error as Error).message));
  // Pedidos não pagos em 7 dias: cancelados sempre, com ou sem armazenamento de arquivos.
  const unpaid = await expireUnpaidOrders({simulate}).catch(error => { console.error('Pedidos não pagos:', (error as Error).message); return {expired: 0}; });
  if (!storageConfigured() || (!simulate && !cleanupEnabled(process.env))) return Response.json({skipped: true, ...unpaid});
  try { return Response.json({...await cleanupFiles({simulate}), ...unpaid}, {headers: {'Cache-Control': 'no-store'}}); }
  catch (error) {
    console.error('Limpeza de arquivos:', (error as Error).message);
    return Response.json({message: 'A limpeza não terminou.'}, {status: 500});
  }
}
