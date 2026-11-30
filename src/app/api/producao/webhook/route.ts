import {createHash, timingSafeEqual} from 'node:crypto';
import {parseWebhookPayload} from '@/lib/server/producao/mappers';
import {recordWebhook} from '@/lib/server/producao/sync';

/**
 * Aviso da produção quando a situação de um pedido muda (Pedido Recebido, Ordem de Producao Criada,
 * Em Producao, Faturado, Enviado, Cancelado). A produção não reenvia: respondemos 200 rápido.
 * Protegido por segredo na URL: /api/producao/webhook?chave=<PRODUCAO_WEBHOOK_SECRET>.
 */
const json = (data: unknown, status = 200) => Response.json(data, {status, headers: {'Cache-Control': 'no-store'}});

function validSecret(given: string | null) {
  const expected = process.env.PRODUCAO_WEBHOOK_SECRET;
  if (!expected || expected.length < 16 || !given) return false;
  const a = createHash('sha256').update(given).digest(), b = createHash('sha256').update(expected).digest();
  return timingSafeEqual(a, b);
}

export async function POST(request: Request) {
  if (!process.env.PRODUCAO_WEBHOOK_SECRET) return json({ok: false, erro: 'Webhook desativado.'}, 503);
  if (!validSecret(new URL(request.url).searchParams.get('chave'))) return json({ok: false, erro: 'Não autorizado.'}, 401);
  const raw = await request.text();
  if (raw.length > 16_000) return json({ok: false, erro: 'Conteúdo muito grande.'}, 413);
  let body: unknown;
  try { body = JSON.parse(raw); } catch { return json({ok: false, erro: 'JSON inválido.'}, 400); }
  try {
    const updated = await recordWebhook(body, parseWebhookPayload(body));
    return json({ok: true, atualizados: updated});
  } catch {
    return json({ok: false, erro: 'Falha ao registrar.'}, 500);
  }
}
