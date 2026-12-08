-- Nomes curtos das bolachas: "Bolacha 10 × 10 quadrada" e "Bolacha 10 × 10 redonda".
-- Só troca o nome original da 011: nome já editado no admin não é alterado. Idempotente.
UPDATE zangraf_products SET data=JSON_SET(data,'$.name','Bolacha 10 × 10 quadrada'),updated_at=now(3) WHERE id='bolacha-quadrada-10x10' AND JSON_UNQUOTE(JSON_EXTRACT(data,'$.name'))='Bolacha de mesa quadrada 10 × 10 cm';
UPDATE zangraf_products SET data=JSON_SET(data,'$.name','Bolacha 10 × 10 redonda'),updated_at=now(3) WHERE id='bolacha-redonda-10x10' AND JSON_UNQUOTE(JSON_EXTRACT(data,'$.name'))='Bolacha de mesa redonda 10 × 10 cm';
