import {adminResponse, requireAdmin} from '@/lib/server/admin-access';
import {getProducaoConfig, producao, ProducaoError} from '@/lib/server/producao/client';
import {describeConfig} from '@/lib/server/producao/config';
import {autoDeliveryEnabled, describeFtpConfig, parseFtpConfig} from '@/lib/server/producao/ftp-config';
import {producaoRouteError} from '@/lib/server/producao/admin-route';

/** Situação da conexão com a produção: configurada? alcançável? credencial aceita? */
export async function GET() {
  try {
    await requireAdmin();
    const config = getProducaoConfig();
    const webhook = {configured: Boolean(process.env.PRODUCAO_WEBHOOK_SECRET), path: '/api/producao/webhook?chave=…'};
    const ftp = describeFtpConfig(parseFtpConfig(process.env)), autoDelivery = autoDeliveryEnabled(process.env);
    const defaultClient = Number(process.env.PRODUCAO_CLIENTE_PADRAO) > 0 ? Number(process.env.PRODUCAO_CLIENTE_PADRAO) : null;
    if (!config) return adminResponse({...describeConfig(null), webhook, defaultClient, ftp, autoDelivery});
    const started = Date.now();
    let reachable = false, authenticated = false, error: string | null = null;
    let perfil: null | {nome: string; ativo: boolean; integracao_api: boolean; diagramacao: boolean; perfis: string[]} = null;
    try {
      if (config.email) {
        const data = await producao.perfilUsuario(config.email);
        perfil = {nome: data.nome, ativo: data.ativo, integracao_api: data.integracao_api, diagramacao: data.diagramacao, perfis: (data.perfis ?? []).map(p => p.titulo)};
      } else {
        // Sem e-mail configurado: um produto inexistente responde 404 quando a credencial é aceita.
        try { await producao.produto(1); } catch (e) { if (!(e instanceof ProducaoError && e.status === 404)) throw e; }
      }
      reachable = true; authenticated = true;
    } catch (e) {
      error = e instanceof ProducaoError ? e.message : 'Falha ao consultar a produção.';
      reachable = e instanceof ProducaoError && ![502, 504].includes(e.status);
      authenticated = reachable && e instanceof ProducaoError && e.status === 404;
    }
    return adminResponse({...describeConfig(config), reachable, authenticated, latencyMs: Date.now() - started, perfil, error, webhook, defaultClient, ftp, autoDelivery});
  } catch (error) { return producaoRouteError(error); }
}
