-- Aceites, lista de e-mails e denúncias de direitos autorais. Só cria tabelas novas. Horários em UTC.
CREATE TABLE IF NOT EXISTS zangraf_consents (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  user_id VARCHAR(36) NOT NULL,
  kind VARCHAR(12) NOT NULL,
  granted BOOLEAN NOT NULL,
  version VARCHAR(40) NOT NULL,
  source VARCHAR(40) NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY zangraf_consents_user (user_id, kind, id),
  CHECK (kind IN ('terms','marketing','ai')),
  FOREIGN KEY (user_id) REFERENCES `user`(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS zangraf_marketing_list (
  user_id VARCHAR(36) PRIMARY KEY,
  token CHAR(43) NOT NULL UNIQUE,
  subscribed BOOLEAN NOT NULL,
  version VARCHAR(40) NOT NULL,
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  FOREIGN KEY (user_id) REFERENCES `user`(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS zangraf_ip_reports (
  id CHAR(36) PRIMARY KEY,
  protocol VARCHAR(24) NOT NULL UNIQUE,
  name VARCHAR(120) NOT NULL,
  email VARCHAR(254) NOT NULL,
  relation VARCHAR(20) NOT NULL,
  work TEXT NOT NULL,
  location TEXT NOT NULL,
  details TEXT NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'recebida',
  confirmation_sent BOOLEAN NOT NULL DEFAULT FALSE,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY zangraf_ip_reports_created (created_at),
  CHECK (status IN ('recebida','em_analise','aguardando','resolvida','rejeitada'))
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS zangraf_ip_report_files (
  id CHAR(36) PRIMARY KEY,
  report_id CHAR(36) NOT NULL,
  filename VARCHAR(150) NOT NULL,
  content_type VARCHAR(40) NOT NULL,
  size_bytes INT NOT NULL,
  pathname VARCHAR(300) NOT NULL UNIQUE,
  KEY zangraf_ip_report_files_report (report_id),
  FOREIGN KEY (report_id) REFERENCES zangraf_ip_reports(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS zangraf_ip_report_history (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  report_id CHAR(36) NOT NULL,
  admin_id VARCHAR(36) NULL,
  action VARCHAR(40) NOT NULL,
  from_status VARCHAR(20) NULL,
  to_status VARCHAR(20) NULL,
  reason TEXT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY zangraf_ip_report_history_report (report_id, id),
  FOREIGN KEY (report_id) REFERENCES zangraf_ip_reports(id),
  FOREIGN KEY (admin_id) REFERENCES `user`(id) ON DELETE SET NULL
) ENGINE=InnoDB;
