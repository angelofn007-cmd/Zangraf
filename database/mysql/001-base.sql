-- Estrutura do site Zangraf em MySQL (substitui as migrações PostgreSQL de database/postgres-antigo).
-- Pré-requisito: tabelas de login do better-auth (user, session, account, verification, rateLimit).
-- Idempotente: CREATE TABLE IF NOT EXISTS. Horários em UTC (DATETIME(3)).

CREATE TABLE IF NOT EXISTS zangraf_products (
  id VARCHAR(100) PRIMARY KEY,
  data JSON NOT NULL,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  demonstrative BOOLEAN NOT NULL DEFAULT TRUE,
  price_rules JSON NOT NULL DEFAULT (JSON_ARRAY()),
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  CHECK (JSON_TYPE(data) = 'OBJECT')
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS zangraf_admins (
  user_id VARCHAR(36) PRIMARY KEY,
  granted_by VARCHAR(36) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  FOREIGN KEY (user_id) REFERENCES `user`(id) ON DELETE CASCADE,
  FOREIGN KEY (granted_by) REFERENCES `user`(id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS zangraf_projects (
  id CHAR(36) PRIMARY KEY,
  user_id VARCHAR(36) NOT NULL,
  product_id VARCHAR(100) NULL,
  configuration JSON NULL,
  layout JSON NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY zangraf_projects_user (user_id),
  FOREIGN KEY (user_id) REFERENCES `user`(id) ON DELETE CASCADE,
  FOREIGN KEY (product_id) REFERENCES zangraf_products(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS zangraf_orders (
  id CHAR(36) PRIMARY KEY,
  user_id VARCHAR(36) NOT NULL,
  request_key VARCHAR(80) NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'draft',
  items JSON NOT NULL,
  shipping_address JSON NULL,
  subtotal_cents BIGINT NOT NULL,
  shipping_cents BIGINT NULL,
  total_cents BIGINT NULL,
  payment_provider VARCHAR(50) NULL,
  payment_reference VARCHAR(200) NULL UNIQUE,
  -- Integração com a produção (SAX)
  sax_os INT NULL,
  sax_pedido_id INT NULL,
  sax_status VARCHAR(80) NULL,
  sax_localizador VARCHAR(80) NULL COMMENT 'rastreio dos Correios enviado pelo webhook',
  sax_synced_at DATETIME(3) NULL,
  sax_error TEXT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE KEY zangraf_orders_request (user_id, request_key),
  KEY zangraf_orders_user (user_id),
  KEY zangraf_orders_sax_os (sax_os),
  KEY zangraf_orders_sax_pedido (sax_pedido_id),
  CHECK (status IN ('draft','awaiting_payment','paid','production','shipped','cancelled')),
  CHECK (subtotal_cents >= 0), CHECK (shipping_cents >= 0), CHECK (total_cents >= 0),
  FOREIGN KEY (user_id) REFERENCES `user`(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS zangraf_payment_events (
  provider VARCHAR(50) NOT NULL,
  event_id VARCHAR(200) NOT NULL,
  received_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (provider, event_id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS zangraf_settings (
  `key` VARCHAR(200) PRIMARY KEY,
  data JSON NOT NULL,
  updated_by VARCHAR(36) NULL,
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  CHECK (JSON_TYPE(data) = 'OBJECT'),
  FOREIGN KEY (updated_by) REFERENCES `user`(id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS zangraf_receipts (
  id CHAR(36) PRIMARY KEY,
  order_id CHAR(36) NOT NULL,
  amount_cents BIGINT NOT NULL,
  method VARCHAR(20) NOT NULL,
  reference VARCHAR(200) NOT NULL UNIQUE,
  paid_at DATETIME(3) NOT NULL,
  recorded_by VARCHAR(36) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY zangraf_receipts_date (paid_at),
  KEY zangraf_receipts_order (order_id),
  CHECK (amount_cents > 0),
  CHECK (method IN ('pix','transfer','card','cash','other')),
  FOREIGN KEY (order_id) REFERENCES zangraf_orders(id),
  FOREIGN KEY (recorded_by) REFERENCES `user`(id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS zangraf_admin_audit (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  user_id VARCHAR(36) NULL,
  action VARCHAR(80) NOT NULL,
  target_id VARCHAR(200) NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  FOREIGN KEY (user_id) REFERENCES `user`(id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS zangraf_order_files (
  id CHAR(36) PRIMARY KEY,
  order_id CHAR(36) NOT NULL,
  item_key VARCHAR(100) NOT NULL,
  filename VARCHAR(255) NOT NULL,
  pathname VARCHAR(500) NOT NULL UNIQUE,
  width_px INT NOT NULL, height_px INT NOT NULL, dpi INT NOT NULL,
  max_bytes BIGINT NOT NULL DEFAULT 0, size_bytes BIGINT NOT NULL DEFAULT 0,
  uploaded BOOLEAN NOT NULL DEFAULT FALSE, verified BOOLEAN NOT NULL DEFAULT FALSE,
  token_expires_at DATETIME(3) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE KEY zangraf_files_item (order_id, item_key, filename),
  KEY zangraf_files_order (order_id),
  FOREIGN KEY (order_id) REFERENCES zangraf_orders(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS zangraf_production_emails (
  order_id CHAR(36) NOT NULL,
  batch INT NOT NULL,
  recipient VARCHAR(255) NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'pending',
  provider_id VARCHAR(200) NULL,
  error TEXT NULL,
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (order_id, batch),
  FOREIGN KEY (order_id) REFERENCES zangraf_orders(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS zangraf_album_shares (
  id CHAR(36) PRIMARY KEY,
  token VARCHAR(64) NOT NULL UNIQUE,
  user_id VARCHAR(36) NOT NULL,
  project_id VARCHAR(80) NOT NULL,
  album_name VARCHAR(100) NOT NULL,
  version INT NOT NULL DEFAULT 1,
  pages JSON NOT NULL DEFAULT (JSON_ARRAY()),
  pending JSON NULL,
  bytes BIGINT NOT NULL DEFAULT 0,
  status VARCHAR(20) NOT NULL DEFAULT 'uploading',
  approved_by VARCHAR(100) NULL,
  approved_at DATETIME(3) NULL,
  expires_at DATETIME(3) NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE KEY zangraf_album_shares_project (user_id, project_id),
  KEY zangraf_album_shares_expires (expires_at),
  CHECK (status IN ('uploading','waiting','changes','approved')),
  FOREIGN KEY (user_id) REFERENCES `user`(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS zangraf_album_comments (
  id CHAR(36) PRIMARY KEY,
  share_id CHAR(36) NOT NULL,
  version INT NOT NULL,
  page INT NOT NULL,
  author VARCHAR(100) NOT NULL,
  body TEXT NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY zangraf_album_comments_share (share_id, created_at),
  FOREIGN KEY (share_id) REFERENCES zangraf_album_shares(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- Cadastro completo do cliente: os dados que POST /cliente da API pede.
CREATE TABLE IF NOT EXISTS zangraf_customer_profiles (
  user_id VARCHAR(36) PRIMARY KEY,
  kind CHAR(1) NOT NULL COMMENT 'F = CPF, J = CNPJ',
  document VARCHAR(14) NOT NULL COMMENT 'só dígitos',
  name VARCHAR(255) NULL, email VARCHAR(255) NULL, phone VARCHAR(40) NULL,
  cep VARCHAR(8) NULL, street VARCHAR(255) NULL, number VARCHAR(40) NULL, complement VARCHAR(255) NULL,
  district VARCHAR(255) NULL, city VARCHAR(255) NULL, state CHAR(2) NULL,
  certified_at DATETIME(3) NULL,
  sax_client_id INT NULL COMMENT 'código do cliente no SAX',
  sax_synced_at DATETIME(3) NULL,
  sax_error TEXT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE KEY zangraf_customer_profiles_document (kind, document),
  KEY zangraf_customer_profiles_certified (certified_at),
  CHECK (kind IN ('F','J')),
  FOREIGN KEY (user_id) REFERENCES `user`(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- ===================== Códigos SAX de cada produto do site =====================
-- tipo: album (lâmina + capa), estojo (3 códigos), acessorio (1 código), kit.
-- capa_regra: unica (Acrílico, PS...), cada_5 (Anti-Risco: dorso muda a cada 5 lâminas),
--             faixas_1500 (1500 g: até 20 e 21 a 40 lâminas), personalizada.
CREATE TABLE IF NOT EXISTS zangraf_sax_product_map (
  site_product_id VARCHAR(150) PRIMARY KEY,
  -- Códigos usados hoje pela administração (aba Produção → mapa) e pela geração da OS.
  lamina_codigo INT UNSIGNED NULL,
  capa_codigo INT UNSIGNED NULL,
  estojo_codigo INT UNSIGNED NULL,
  tipo VARCHAR(20) NOT NULL DEFAULT 'album',
  capa_regra VARCHAR(20) NOT NULL DEFAULT 'unica',
  lamina_quantidade VARCHAR(20) NOT NULL DEFAULT 'por_lamina' COMMENT 'por_lamina = lâminas × álbuns; por_album = 1 por álbum',
  snapshot JSON NULL COMMENT 'dimensões do GET /produtos/<codigo> e conferência',
  checked_at DATETIME(3) NULL,
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  CHECK (tipo IN ('album','estojo','acessorio','kit')),
  CHECK (capa_regra IN ('unica','cada_5','faixas_1500','personalizada')),
  CHECK (lamina_quantidade IN ('por_lamina','por_album'))
) ENGINE=InnoDB;

-- Uma linha por código. codigo fica NULL (em branco) até ser preenchido.
-- parte: lamina (1 por álbum), capa (por faixa de lâminas), componente (estojo: 3; acessório: 1).
CREATE TABLE IF NOT EXISTS zangraf_sax_product_codes (
  id INT AUTO_INCREMENT PRIMARY KEY,
  site_product_id VARCHAR(150) NOT NULL,
  parte VARCHAR(20) NOT NULL,
  ordem INT NOT NULL DEFAULT 1,
  rotulo VARCHAR(80) NOT NULL,
  laminas_de INT NULL COMMENT 'capa: menor quantidade de lâminas da faixa',
  laminas_ate INT NULL COMMENT 'capa: maior quantidade de lâminas da faixa',
  codigo INT UNSIGNED NULL COMMENT 'código do produto no SAX (em branco até cadastrar)',
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE KEY zangraf_sax_codes_slot (site_product_id, parte, ordem),
  KEY zangraf_sax_codes_codigo (codigo),
  CHECK (parte IN ('lamina','capa','componente')),
  FOREIGN KEY (site_product_id) REFERENCES zangraf_sax_product_map(site_product_id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- ===================== Espelho da API de Diagramação (SAX) =====================
-- GET /produtos e /produtos/<codigo>
CREATE TABLE IF NOT EXISTS zangraf_sax_produtos (
  codigo INT UNSIGNED PRIMARY KEY,
  descricao VARCHAR(255) NOT NULL,
  sigla VARCHAR(50) NULL,
  tipo VARCHAR(40) NULL COMMENT 'Foto, Encadernação, Estojo, Outros',
  tipo_codigo INT NULL,
  ativo BOOLEAN NOT NULL DEFAULT TRUE,
  sem_dimensao BOOLEAN NOT NULL DEFAULT FALSE,
  dimensoes JSON NULL COMMENT 'mm, sangria e px a 300 dpi',
  disposicao VARCHAR(40) NULL,
  arquivos_minimo INT NULL,
  personalizado BOOLEAN NULL,
  combina JSON NULL COMMENT 'encadernações e estojos que combinam (detalhe)',
  sincronizado_em DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
) ENGINE=InnoDB;

-- POST /os e GET /os/<codigo>
CREATE TABLE IF NOT EXISTS zangraf_sax_os (
  os INT PRIMARY KEY,
  pedido_id INT NULL,
  order_id CHAR(36) NULL,
  chave_integracao VARCHAR(64) NULL UNIQUE,
  cliente_codigo INT NOT NULL,
  cliente_nome VARCHAR(255) NULL,
  contrato VARCHAR(80) NULL,
  observacoes TEXT NULL,
  status INT NULL, status_descricao VARCHAR(120) NULL, situacao VARCHAR(10) NULL,
  data_cadastro DATE NULL, previsao_entrega DATE NULL,
  total_geral DECIMAL(12,2) NULL,
  repetida BOOLEAN NOT NULL DEFAULT FALSE,
  criado_em DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  atualizado_em DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY zangraf_sax_os_order (order_id),
  FOREIGN KEY (order_id) REFERENCES zangraf_orders(id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS zangraf_sax_os_produtos (
  id INT AUTO_INCREMENT PRIMARY KEY,
  os INT NOT NULL,
  codigo INT UNSIGNED NOT NULL,
  descricao VARCHAR(255) NULL,
  quantidade INT NOT NULL,
  unitario DECIMAL(12,2) NULL,
  total DECIMAL(12,2) NULL,
  op VARCHAR(30) NULL,
  KEY zangraf_sax_os_produtos_os (os),
  FOREIGN KEY (os) REFERENCES zangraf_sax_os(os) ON DELETE CASCADE
) ENGINE=InnoDB;

-- POST /pedido e GET /pedido/<id> (fluxo de formandos)
CREATE TABLE IF NOT EXISTS zangraf_sax_pedidos (
  pedido_id INT PRIMARY KEY,
  order_id CHAR(36) NULL,
  cliente_id INT NULL,
  codigo_formando VARCHAR(50) NULL,
  nome_aluno VARCHAR(255) NOT NULL,
  email_aluno VARCHAR(255) NOT NULL,
  cpf_aluno VARCHAR(14) NOT NULL,
  endereco JSON NOT NULL COMMENT 'endereco_rua, _logradouro, _numero, _complemento, _cep, _bairro, _cidade, _estado',
  produtos JSON NOT NULL COMMENT '[{codigo, quantidade_fotos, url}]',
  webhook VARCHAR(500) NULL,
  status VARCHAR(40) NULL, os VARCHAR(30) NULL, op VARCHAR(30) NULL,
  criado_em DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  atualizado_em DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  FOREIGN KEY (order_id) REFERENCES zangraf_orders(id) ON DELETE SET NULL
) ENGINE=InnoDB;

-- POST /diagramacao/<id_item> e consultas (um álbum por linha)
CREATE TABLE IF NOT EXISTS zangraf_sax_diagramacoes (
  id INT PRIMARY KEY COMMENT 'id do álbum na API',
  order_id CHAR(36) NULL,
  project_id VARCHAR(80) NULL,
  item INT NOT NULL, item_capa INT NULL,
  pasta VARCHAR(80) NOT NULL,
  aprovacao VARCHAR(12) NOT NULL DEFAULT 'MANUAL',
  finalizar BOOLEAN NOT NULL DEFAULT TRUE,
  situacao VARCHAR(30) NOT NULL COMMENT 'AGUARDANDO_FOTOS, GERANDO, AGUARDANDO_APROVACAO, APROVADO, CONCLUIDO, ALTERACAO, ERRO',
  fotos_faltando INT NOT NULL DEFAULT 0,
  laminas JSON NULL, revisao JSON NULL,
  mensagem TEXT NULL,
  link VARCHAR(500) NULL, link_validade DATETIME(3) NULL,
  criado_em DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  atualizado_em DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY zangraf_sax_diag_item (item),
  KEY zangraf_sax_diag_order (order_id),
  FOREIGN KEY (order_id) REFERENCES zangraf_orders(id) ON DELETE SET NULL
) ENGINE=InnoDB;

-- POST /fontes/verificar e POST /fontes (código = SHA-256 do arquivo)
CREATE TABLE IF NOT EXISTS zangraf_sax_fontes (
  codigo CHAR(64) PRIMARY KEY,
  familia VARCHAR(150) NULL, estilo VARCHAR(80) NULL, nome VARCHAR(200) NULL,
  formato VARCHAR(5) NULL, tamanho INT NULL,
  so_gerar BOOLEAN NOT NULL DEFAULT FALSE,
  enviada_em DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
) ENGINE=InnoDB;

-- Trilha das chamadas à API (nunca guarda tokens)
CREATE TABLE IF NOT EXISTS zangraf_sax_log (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  action VARCHAR(60) NOT NULL,
  target VARCHAR(200) NULL,
  ok BOOLEAN NOT NULL,
  status INT NULL,
  message VARCHAR(500) NULL,
  KEY zangraf_sax_log_at (at)
) ENGINE=InnoDB;

-- Webhook da produção (ela não reenvia: guardamos tudo como chegou)
CREATE TABLE IF NOT EXISTS zangraf_sax_webhooks (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  received_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  pedido_id INT NULL, os VARCHAR(30) NULL, situacao VARCHAR(80) NULL, localizador VARCHAR(80) NULL,
  payload JSON NOT NULL,
  KEY zangraf_sax_webhooks_received (received_at),
  KEY zangraf_sax_webhooks_pedido (pedido_id)
) ENGINE=InnoDB;
