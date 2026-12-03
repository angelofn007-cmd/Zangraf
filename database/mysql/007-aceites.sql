-- Aceite do aviso de produto personalizado (um por pedido) e aprovações de diagramação.
-- Só cria tabelas novas. Horários em UTC.
CREATE TABLE IF NOT EXISTS zangraf_order_acceptances (
  order_id CHAR(36) PRIMARY KEY,
  user_id VARCHAR(36) NOT NULL,
  accepted BOOLEAN NOT NULL,
  version VARCHAR(40) NOT NULL,
  notice_text TEXT NOT NULL COMMENT 'texto exato mostrado ao cliente',
  accepted_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY zangraf_order_acceptances_user (user_id),
  CHECK (accepted = TRUE),
  FOREIGN KEY (order_id) REFERENCES zangraf_orders(id)
) ENGINE=InnoDB;

-- origin: pedido = o dono da conta ao finalizar; link = quem abriu o link de aprovação (nome digitado, não conferido).
CREATE TABLE IF NOT EXISTS zangraf_layout_approvals (
  id CHAR(36) PRIMARY KEY,
  origin VARCHAR(10) NOT NULL,
  user_id VARCHAR(36) NOT NULL COMMENT 'dono da conta',
  order_id CHAR(36) NULL,
  project_id VARCHAR(80) NOT NULL,
  project_version VARCHAR(60) NOT NULL,
  approved_by VARCHAR(100) NOT NULL,
  reference JSON NOT NULL COMMENT 'arquivos ou link aprovados',
  approved_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY zangraf_layout_approvals_order (order_id),
  KEY zangraf_layout_approvals_project (user_id, project_id),
  CHECK (origin IN ('pedido','link')),
  FOREIGN KEY (order_id) REFERENCES zangraf_orders(id)
) ENGINE=InnoDB;
