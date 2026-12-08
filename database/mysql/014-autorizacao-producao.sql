-- Autorização da administração para mandar à produção um pedido sem o pagamento integral.
-- Sem ela, a OS e os arquivos só vão depois de os recebimentos cobrirem o total.
SET @col = (SELECT COUNT(*) FROM information_schema.columns
  WHERE table_schema = DATABASE() AND table_name = 'zangraf_orders' AND column_name = 'production_authorized_at');
SET @sql = IF(@col = 0, 'ALTER TABLE zangraf_orders
  ADD COLUMN production_authorized_at DATETIME(3) NULL COMMENT ''Administrador liberou a produção sem o pagamento integral'',
  ADD COLUMN production_authorized_by VARCHAR(36) NULL,
  ADD COLUMN production_authorized_reason VARCHAR(300) NULL', 'DO 0');
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;
