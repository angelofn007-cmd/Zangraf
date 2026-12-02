-- Códigos SAX por gramatura e acabamento: cada álbum tem 4 códigos de lâmina
-- (500 g e 800 g, fosco e brilho) e a capa Anti-Risco tem um código por quantidade de lâminas e gramatura.
-- Idempotente.

SET @col = (SELECT COUNT(*) FROM information_schema.columns
  WHERE table_schema = DATABASE() AND table_name = 'zangraf_sax_product_codes' AND column_name = 'gramatura');
SET @sql = IF(@col = 0, 'ALTER TABLE zangraf_sax_product_codes ADD COLUMN gramatura VARCHAR(20) NULL COMMENT ''500 g ou 800 g (lâmina e capa Anti-Risco)'' AFTER laminas_ate', 'DO 0');
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @col = (SELECT COUNT(*) FROM information_schema.columns
  WHERE table_schema = DATABASE() AND table_name = 'zangraf_sax_product_codes' AND column_name = 'acabamento');
SET @sql = IF(@col = 0, 'ALTER TABLE zangraf_sax_product_codes ADD COLUMN acabamento VARCHAR(20) NULL COMMENT ''Fosco ou Brilho (lâmina)'' AFTER gramatura', 'DO 0');
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- Nova regra de capa "nenhuma" (Tecido: só as lâminas são personalizáveis).
SET @chk = (SELECT tc.CONSTRAINT_NAME FROM information_schema.TABLE_CONSTRAINTS tc
  JOIN information_schema.CHECK_CONSTRAINTS cc ON cc.CONSTRAINT_SCHEMA = tc.CONSTRAINT_SCHEMA AND cc.CONSTRAINT_NAME = tc.CONSTRAINT_NAME
  WHERE tc.TABLE_SCHEMA = DATABASE() AND tc.TABLE_NAME = 'zangraf_sax_product_map' AND tc.CONSTRAINT_TYPE = 'CHECK'
    AND cc.CHECK_CLAUSE LIKE '%capa_regra%' AND cc.CHECK_CLAUSE NOT LIKE '%nenhuma%' LIMIT 1);
SET @sql = IF(@chk IS NULL, 'DO 0', CONCAT('ALTER TABLE zangraf_sax_product_map DROP CHECK `', @chk, '`'));
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @chk = (SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'zangraf_sax_product_map' AND CONSTRAINT_NAME = 'zangraf_sax_map_capa_regra');
SET @sql = IF(@chk = 0, 'ALTER TABLE zangraf_sax_product_map ADD CONSTRAINT zangraf_sax_map_capa_regra CHECK (capa_regra IN (''unica'',''cada_5'',''faixas_1500'',''nenhuma'',''personalizada''))', 'DO 0');
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;
