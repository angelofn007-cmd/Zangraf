-- Bolachas abrem no diagramador como foto única: sem lâminas e sem capa, uma foto de 10 × 10 cm
-- (medida do SAX: 100 × 100 mm, sem sangria, 1181 × 1181 px a 300 DPI). A redonda mostra o círculo do corte.
-- Só altera o produto que ainda não tem medida de impressão (edição feita no admin não é sobrescrita). Idempotente.
UPDATE zangraf_products
SET data=JSON_SET(data,
  '$.singlePhoto',CAST('true' AS JSON),
  '$.printSizes',JSON_ARRAY(JSON_OBJECT('label','10 × 10 cm','widthMm',100,'heightMm',100,'bleedMm',0,'dpi',300))),
  updated_at=now(3)
WHERE id='bolacha-quadrada-10x10' AND JSON_EXTRACT(data,'$.printSizes') IS NULL AND JSON_EXTRACT(data,'$.singlePhoto') IS NULL;
UPDATE zangraf_products
SET data=JSON_SET(data,
  '$.singlePhoto',CAST('true' AS JSON),
  '$.photoShape','round',
  '$.printSizes',JSON_ARRAY(JSON_OBJECT('label','10 × 10 cm','widthMm',100,'heightMm',100,'bleedMm',0,'dpi',300))),
  updated_at=now(3)
WHERE id='bolacha-redonda-10x10' AND JSON_EXTRACT(data,'$.printSizes') IS NULL AND JSON_EXTRACT(data,'$.singlePhoto') IS NULL;
