import {AdminError, adminResponse, readAdminBody, requireAdmin} from '@/lib/server/admin-access';
import {getDatabase} from '@/lib/server/db';
import {getPrintModels} from '@/lib/server/diagrammer-models';
import {deleteProductMap, listProductMaps, saveProductMap} from '@/lib/server/producao/sync';
import {auditAdmin, producaoRouteError} from '@/lib/server/producao/admin-route';

/** Produtos do site e a associação com os códigos do SAX (lâmina, capa, estojo). */
export async function GET() {
  try {
    await requireAdmin();
    const [products, maps, models] = await Promise.all([
      getDatabase().query("SELECT id,data->>'$.name' AS name,data->>'$.kind' AS kind,data->>'$.printSizes[0].label' AS size,active,data FROM zangraf_products ORDER BY data->>'$.name'"),
      listProductMaps().catch(() => []),
      getPrintModels().catch(() => []),
    ]);
    const stocks: Record<string, string[]> = {};
    for (const model of models) stocks[model.productId] = [...new Set([...(stocks[model.productId] ?? []), ...model.variants.map(v => v.stock).filter((s): s is string => !!s)])];
    return adminResponse({
      products: products.rows.map(({data, ...row}) => ({
        ...row, kind: row.kind ?? 'album', hasModel: models.some(m => m.productId === row.id), stocks: stocks[row.id] ?? [],
        // O necessário para o editor de códigos (espaços de lâmina e capa por regra).
        detail: {id: row.id, kind: data?.kind, category: data?.category, printSizes: data?.printSizes, options: {sheets: data?.options?.sheets, covers: data?.options?.covers}},
      })),
      maps,
    });
  } catch (error) { return producaoRouteError(error); }
}

export async function PUT(request: Request) {
  try {
    const session = await requireAdmin(request);
    const map = await saveProductMap(await readAdminBody(request));
    await auditAdmin(session.user.id, 'sax-map-save', map.siteProductId);
    return adminResponse({map});
  } catch (error) { return producaoRouteError(error); }
}

export async function DELETE(request: Request) {
  try {
    const session = await requireAdmin(request);
    const body = await readAdminBody(request);
    if (typeof body.siteProductId !== 'string' || !body.siteProductId || body.siteProductId.length > 150) throw new AdminError('Associação inválida.', 400);
    await deleteProductMap(body.siteProductId);
    await auditAdmin(session.user.id, 'sax-map-delete', body.siteProductId);
    return adminResponse({deleted: true});
  } catch (error) { return producaoRouteError(error); }
}
