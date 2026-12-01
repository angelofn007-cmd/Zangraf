import {defaultCapaRegra, defaultSlots, saxTipo} from '../src/lib/sax-codes.mjs';

/**
 * Cria, para cada produto do site que ainda não tem, os espaços dos códigos SAX em branco
 * (lâmina, capas por faixa de lâminas, componentes de estojo/acessório).
 * Não mexe em produtos que já têm códigos. `client`: conexão do mysql-query (query com $1...).
 */
export async function ensureBlankSaxCodes(client, log = console.log) {
  const missing = await client.query('SELECT p.id,p.data FROM zangraf_products p LEFT JOIN zangraf_sax_product_map m ON m.site_product_id=p.id WHERE m.site_product_id IS NULL');
  for (const row of missing.rows) {
    const regra = defaultCapaRegra(row.data);
    await client.query('INSERT IGNORE INTO zangraf_sax_product_map(site_product_id,tipo,capa_regra) VALUES($1,$2,$3)', [row.id, saxTipo(row.data), regra]);
    for (const slot of defaultSlots(row.data, regra)) {
      await client.query('INSERT IGNORE INTO zangraf_sax_product_codes(site_product_id,parte,ordem,rotulo,laminas_de,laminas_ate,codigo) VALUES($1,$2,$3,$4,$5,$6,NULL)',
        [row.id, slot.parte, slot.ordem, slot.rotulo, slot.laminasDe, slot.laminasAte]);
    }
  }
  if (missing.rowCount) log(`Códigos SAX: espaços em branco criados para ${missing.rowCount} produtos.`);
  return missing.rowCount;
}
