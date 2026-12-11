import {readFile} from 'node:fs/promises';
import {defaultCapaRegra, defaultSlots, saxTipo} from '../src/lib/sax-codes.mjs';

const productOf = row => ({...row.data, id: row.id});

async function insertSlots(client, id, slots) {
  for (const slot of slots) {
    await client.query('INSERT IGNORE INTO zangraf_sax_product_codes(site_product_id,parte,ordem,rotulo,laminas_de,laminas_ate,gramatura,acabamento,codigo) VALUES($1,$2,$3,$4,$5,$6,$7,$8,NULL)',
      [id, slot.parte, slot.ordem, slot.rotulo, slot.laminasDe, slot.laminasAte, slot.gramatura ?? null, slot.acabamento ?? null]);
  }
}

/**
 * Cria, para cada produto do site que ainda não tem, os espaços dos códigos SAX em branco
 * (4 lâminas, capas por faixa/gramatura, componentes de estojo/acessório).
 * Não mexe em produtos que já têm códigos. `client`: conexão do mysql-query (query com $1...).
 */
export async function ensureBlankSaxCodes(client, log = console.log) {
  const missing = await client.query('SELECT p.id,p.data FROM zangraf_products p LEFT JOIN zangraf_sax_product_map m ON m.site_product_id=p.id WHERE m.site_product_id IS NULL');
  for (const row of missing.rows) {
    const product = productOf(row), regra = defaultCapaRegra(product);
    await client.query('INSERT IGNORE INTO zangraf_sax_product_map(site_product_id,tipo,capa_regra) VALUES($1,$2,$3)', [row.id, saxTipo(product), regra]);
    await insertSlots(client, row.id, defaultSlots(product, regra));
  }
  if (missing.rowCount) log(`Códigos SAX: espaços em branco criados para ${missing.rowCount} produtos.`);
  return missing.rowCount;
}

/**
 * Códigos conhecidos da produção (database/sax-codigos.json): preenche só os espaços em branco.
 * Produtos ainda no formato antigo (1 lâmina só) e sem nenhum código digitado ganham os espaços novos
 * (4 lâminas e capa por gramatura). Nunca apaga nem troca um código que a equipe digitou no admin.
 */
export async function applySaxCodeDefaults(client, log = console.log) {
  let file;
  try { file = JSON.parse(await readFile(new URL('../database/sax-codigos.json', import.meta.url), 'utf8')); } catch { return 0; }
  let filled = 0, rebuilt = 0;
  for (const [id, entry] of Object.entries(file.produtos ?? {})) {
    const found = await client.query('SELECT id,data FROM zangraf_products WHERE id=$1', [id]);
    if (!found.rowCount) continue;
    const product = productOf(found.rows[0]);
    const saved = await client.query('SELECT parte,gramatura,codigo FROM zangraf_sax_product_codes WHERE site_product_id=$1', [id]);
    const oldFormat = !saved.rowCount || saved.rows.some(r => r.parte === 'lamina' && !r.gramatura);
    const untouched = saved.rows.every(r => r.codigo === null);
    if (oldFormat && untouched) {
      await client.query('INSERT INTO zangraf_sax_product_map(site_product_id,tipo,capa_regra) VALUES($1,$2,$3) AS novo ON DUPLICATE KEY UPDATE capa_regra=novo.capa_regra,tipo=novo.tipo', [id, saxTipo(product), entry.capaRegra]);
      await client.query('DELETE FROM zangraf_sax_product_codes WHERE site_product_id=$1', [id]);
      await insertSlots(client, id, defaultSlots(product, entry.capaRegra));
      rebuilt++;
    } else if ((saxTipo(product) === 'album' || saxTipo(product) === 'kit') && !saved.rows.some(r => r.parte === 'lamina')) {
      // Kit novo (era estojo): já tem o código do estojo, faltam os espaços de lâmina e capa. Só acrescenta o que falta.
      await client.query('UPDATE zangraf_sax_product_map SET tipo=$2,capa_regra=$3 WHERE site_product_id=$1', [id, saxTipo(product), entry.capaRegra]);
      await insertSlots(client, id, defaultSlots(product, entry.capaRegra));
      rebuilt++;
    }
    for (const c of entry.codigos ?? []) {
      const result = await client.query(`UPDATE zangraf_sax_product_codes SET codigo=$1,updated_at=now(3)
        WHERE site_product_id=$2 AND parte=$3 AND codigo IS NULL AND gramatura <=> $4 AND acabamento <=> $5 AND laminas_de <=> $6`,
        [c.codigo, id, c.parte, c.gramatura ?? null, c.acabamento ?? null, c.laminasDe ?? null]);
      filled += result.rowCount ?? 0;
    }
    // Colunas antigas (conferência de medidas): primeira lâmina e primeira capa.
    const first = entry.codigos ?? [];
    await client.query('UPDATE zangraf_sax_product_map SET lamina_codigo=COALESCE(lamina_codigo,$2),capa_codigo=COALESCE(capa_codigo,$3) WHERE site_product_id=$1',
      [id, first.find(c => c.parte === 'lamina')?.codigo ?? null, first.find(c => c.parte === 'capa')?.codigo ?? null]);
  }
  if (rebuilt || filled) log(`Códigos SAX: ${rebuilt} produto(s) no formato novo, ${filled} código(s) preenchido(s) da lista da produção.`);
  return filled;
}
