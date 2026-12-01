-- Entrega à produção: pedido pago → OS → JPGs de impressão pelo FTP da produção.
-- Guarda no banco o caminho de cada JPG (temporário e no FTP), a conferência (SHA-256) e a situação do envio.
-- Idempotente: cada coluna só é criada se ainda não existir.

SET @col = (SELECT COUNT(*) FROM information_schema.columns
  WHERE table_schema = DATABASE() AND table_name = 'zangraf_order_files' AND column_name = 'ftp_path');
SET @sql = IF(@col = 0, 'ALTER TABLE zangraf_order_files ADD COLUMN ftp_path VARCHAR(600) NULL COMMENT ''Caminho do JPG no FTP da produção'' AFTER pathname', 'DO 0');
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @col = (SELECT COUNT(*) FROM information_schema.columns
  WHERE table_schema = DATABASE() AND table_name = 'zangraf_order_files' AND column_name = 'sha256');
SET @sql = IF(@col = 0, 'ALTER TABLE zangraf_order_files ADD COLUMN sha256 CHAR(64) NULL AFTER ftp_path', 'DO 0');
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @col = (SELECT COUNT(*) FROM information_schema.columns
  WHERE table_schema = DATABASE() AND table_name = 'zangraf_order_files' AND column_name = 'delivered_at');
SET @sql = IF(@col = 0, 'ALTER TABLE zangraf_order_files ADD COLUMN delivered_at DATETIME(3) NULL COMMENT ''Quando o JPG chegou (e foi conferido) no FTP'' AFTER sha256', 'DO 0');
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @col = (SELECT COUNT(*) FROM information_schema.columns
  WHERE table_schema = DATABASE() AND table_name = 'zangraf_order_files' AND column_name = 'blob_deleted_at');
SET @sql = IF(@col = 0, 'ALTER TABLE zangraf_order_files ADD COLUMN blob_deleted_at DATETIME(3) NULL COMMENT ''Cópia temporária apagada depois da entrega'' AFTER delivered_at', 'DO 0');
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @col = (SELECT COUNT(*) FROM information_schema.columns
  WHERE table_schema = DATABASE() AND table_name = 'zangraf_orders' AND column_name = 'delivery_status');
SET @sql = IF(@col = 0, 'ALTER TABLE zangraf_orders ADD COLUMN delivery_status VARCHAR(20) NULL COMMENT ''Envio à produção: aguardando, enviando, enviado, erro'' AFTER production_status_at', 'DO 0');
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @col = (SELECT COUNT(*) FROM information_schema.columns
  WHERE table_schema = DATABASE() AND table_name = 'zangraf_orders' AND column_name = 'delivery_error');
SET @sql = IF(@col = 0, 'ALTER TABLE zangraf_orders ADD COLUMN delivery_error VARCHAR(500) NULL AFTER delivery_status', 'DO 0');
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @col = (SELECT COUNT(*) FROM information_schema.columns
  WHERE table_schema = DATABASE() AND table_name = 'zangraf_orders' AND column_name = 'delivery_attempts');
SET @sql = IF(@col = 0, 'ALTER TABLE zangraf_orders ADD COLUMN delivery_attempts INT NOT NULL DEFAULT 0 AFTER delivery_error', 'DO 0');
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @col = (SELECT COUNT(*) FROM information_schema.columns
  WHERE table_schema = DATABASE() AND table_name = 'zangraf_orders' AND column_name = 'delivery_at');
SET @sql = IF(@col = 0, 'ALTER TABLE zangraf_orders ADD COLUMN delivery_at DATETIME(3) NULL COMMENT ''Última tentativa ou conclusão do envio'' AFTER delivery_attempts', 'DO 0');
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @col = (SELECT COUNT(*) FROM information_schema.columns
  WHERE table_schema = DATABASE() AND table_name = 'zangraf_orders' AND column_name = 'delivery_lock_until');
SET @sql = IF(@col = 0, 'ALTER TABLE zangraf_orders ADD COLUMN delivery_lock_until DATETIME(3) NULL COMMENT ''Evita dois envios do mesmo pedido ao mesmo tempo'' AFTER delivery_at', 'DO 0');
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @col = (SELECT COUNT(*) FROM information_schema.columns
  WHERE table_schema = DATABASE() AND table_name = 'zangraf_sax_os_produtos' AND column_name = 'id_item');
SET @sql = IF(@col = 0, 'ALTER TABLE zangraf_sax_os_produtos ADD COLUMN id_item BIGINT NULL COMMENT ''id_item da produção (pasta do FTP e /upload_ftp)''', 'DO 0');
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @idx = (SELECT COUNT(*) FROM information_schema.statistics
  WHERE table_schema = DATABASE() AND table_name = 'zangraf_orders' AND index_name = 'zangraf_orders_delivery');
SET @sql = IF(@idx = 0, 'CREATE INDEX zangraf_orders_delivery ON zangraf_orders(delivery_status)', 'DO 0');
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- A linha do tempo ganha o tipo "entrega" (envio da OS e dos JPGs à produção; só a equipe vê).
SET @chk = (SELECT tc.CONSTRAINT_NAME FROM information_schema.TABLE_CONSTRAINTS tc
  JOIN information_schema.CHECK_CONSTRAINTS cc ON cc.CONSTRAINT_SCHEMA = tc.CONSTRAINT_SCHEMA AND cc.CONSTRAINT_NAME = tc.CONSTRAINT_NAME
  WHERE tc.TABLE_SCHEMA = DATABASE() AND tc.TABLE_NAME = 'zangraf_order_events' AND tc.CONSTRAINT_TYPE = 'CHECK'
    AND cc.CHECK_CLAUSE LIKE '%kind%' AND cc.CHECK_CLAUSE NOT LIKE '%entrega%' LIMIT 1);
SET @sql = IF(@chk IS NULL, 'DO 0', CONCAT('ALTER TABLE zangraf_order_events DROP CHECK `', @chk, '`'));
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @chk = (SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'zangraf_order_events' AND CONSTRAINT_NAME = 'zangraf_order_events_kind');
SET @sql = IF(@chk = 0, 'ALTER TABLE zangraf_order_events ADD CONSTRAINT zangraf_order_events_kind CHECK (kind IN (''pedido'',''producao'',''entrega''))', 'DO 0');
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;
