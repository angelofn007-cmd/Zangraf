-- Acompanhamento do pedido: situação na produção (status do webhook da API da Zangraf),
-- rastreio e a linha do tempo de cada pedido (cliente, pagamento, equipe e produção).
-- Idempotente: as colunas só são criadas se ainda não existirem.

SET @col = (SELECT COUNT(*) FROM information_schema.columns
  WHERE table_schema = DATABASE() AND table_name = 'zangraf_orders' AND column_name = 'production_status');
SET @sql = IF(@col = 0,
  'ALTER TABLE zangraf_orders ADD COLUMN production_status VARCHAR(20) NULL COMMENT ''RECEBIDO, OS_GERADA, OP_GERADA, FATURADO, ENVIADO, CANCELADO'' AFTER sax_status',
  'DO 0');
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @col = (SELECT COUNT(*) FROM information_schema.columns
  WHERE table_schema = DATABASE() AND table_name = 'zangraf_orders' AND column_name = 'production_status_at');
SET @sql = IF(@col = 0,
  'ALTER TABLE zangraf_orders ADD COLUMN production_status_at DATETIME(3) NULL AFTER production_status',
  'DO 0');
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @idx = (SELECT COUNT(*) FROM information_schema.statistics
  WHERE table_schema = DATABASE() AND table_name = 'zangraf_orders' AND index_name = 'zangraf_orders_production');
SET @sql = IF(@idx = 0, 'CREATE INDEX zangraf_orders_production ON zangraf_orders(production_status)', 'DO 0');
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- Linha do tempo do pedido. kind: pedido (situação no site) ou producao (situação na produção).
-- source: cliente, pagamento, admin, producao (webhook), sistema (geração/consulta da OS).
CREATE TABLE IF NOT EXISTS zangraf_order_events (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  order_id CHAR(36) NOT NULL,
  kind VARCHAR(10) NOT NULL,
  status VARCHAR(30) NOT NULL,
  detail VARCHAR(500) NULL,
  localizador VARCHAR(80) NULL,
  source VARCHAR(12) NOT NULL,
  user_id VARCHAR(36) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY zangraf_order_events_order (order_id, created_at),
  CHECK (kind IN ('pedido','producao')),
  CHECK (source IN ('cliente','pagamento','admin','producao','sistema')),
  FOREIGN KEY (order_id) REFERENCES zangraf_orders(id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES `user`(id) ON DELETE SET NULL
) ENGINE=InnoDB;
