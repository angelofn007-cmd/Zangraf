-- Página inicial escolhida no painel (09/12/2026): cada produto guarda a posição no carrossel do topo (homeFan 1 a 3,
-- com a foto em homeFanImage) e nos destaques "Encontre o seu próximo álbum" (homeFeatured 1 a 12).
-- Aqui só ficam marcadas as escolhas que já estavam fixas no código, para a página continuar igual.
-- Só marca se ninguém tiver posição ainda (não sobrescreve o que o administrador já escolheu).
SET @tem = (SELECT COUNT(*) FROM zangraf_products WHERE JSON_EXTRACT(data,'$.homeFan') IS NOT NULL OR JSON_EXTRACT(data,'$.homeFeatured') IS NOT NULL);
UPDATE zangraf_products SET data=JSON_SET(data,'$.homeFan',1,'$.homeFanImage','/catalogo/d07398722644e1cac8d03230.jpg'),updated_at=now(3)
  WHERE @tem=0 AND id='album-24x34-acrilico' AND JSON_CONTAINS(JSON_EXTRACT(data,'$.imageUrls'),'"/catalogo/d07398722644e1cac8d03230.jpg"');
UPDATE zangraf_products SET data=JSON_SET(data,'$.homeFan',1),updated_at=now(3)
  WHERE @tem=0 AND id='album-24x34-acrilico' AND JSON_EXTRACT(data,'$.homeFan') IS NULL;
UPDATE zangraf_products SET data=JSON_SET(data,'$.homeFan',2),updated_at=now(3) WHERE @tem=0 AND id='album-24x34-antirrisco';
UPDATE zangraf_products SET data=JSON_SET(data,'$.homeFan',3),updated_at=now(3) WHERE @tem=0 AND id='estojo-30x30';
UPDATE zangraf_products SET data=JSON_SET(data,'$.homeFeatured',1),updated_at=now(3) WHERE @tem=0 AND id='album-24x30-acrilico';
UPDATE zangraf_products SET data=JSON_SET(data,'$.homeFeatured',2),updated_at=now(3) WHERE @tem=0 AND id='album-24x24-tecido';
UPDATE zangraf_products SET data=JSON_SET(data,'$.homeFeatured',3),updated_at=now(3) WHERE @tem=0 AND id='album-22x30-1500-gramas';
UPDATE zangraf_products SET data=JSON_SET(data,'$.homeFeatured',4),updated_at=now(3) WHERE @tem=0 AND id='album-24x34-antirrisco';
UPDATE zangraf_products SET data=JSON_SET(data,'$.homeFeatured',5),updated_at=now(3) WHERE @tem=0 AND id='album-24x24-1500-gramas';
UPDATE zangraf_products SET data=JSON_SET(data,'$.homeFeatured',6),updated_at=now(3) WHERE @tem=0 AND id='album-30x22-1500-gramas';
