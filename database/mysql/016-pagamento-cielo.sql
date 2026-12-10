-- Pagamentos online pela Cielo (API E-commerce 3.0): cartão de crédito, cartão de débito e Pix.
-- Cada tentativa é uma linha. O número do cartão nunca chega ao site (vai direto do navegador para a Cielo,
-- pelo Silent Order Post); aqui ficam só a bandeira, os 4 últimos dígitos e as respostas da Cielo.
-- Quando a Cielo confirma o pagamento, o site grava um recebimento (zangraf_receipts, referência "cielo:<PaymentId>")
-- com a forma "card" (crédito ou débito) ou "pix", e o pedido segue o mesmo caminho do recebimento lançado pela equipe.
CREATE TABLE IF NOT EXISTS zangraf_cielo_payments (
  id CHAR(36) PRIMARY KEY,
  order_id CHAR(36) NOT NULL,
  user_id VARCHAR(36) NULL,
  payment_id CHAR(36) NULL COMMENT 'PaymentId da Cielo',
  merchant_order_id VARCHAR(25) NOT NULL,
  kind VARCHAR(10) NOT NULL COMMENT 'credit, debit ou pix',
  amount_cents BIGINT NOT NULL,
  installments TINYINT NOT NULL DEFAULT 1,
  brand VARCHAR(20) NULL,
  last4 CHAR(4) NULL,
  status SMALLINT NULL COMMENT 'Payment.Status da Cielo (2 = pago, 3 = negado, 12 = pendente)',
  return_code VARCHAR(10) NULL,
  return_message VARCHAR(255) NULL,
  eci VARCHAR(4) NULL COMMENT 'Resultado da autenticação 3DS (débito)',
  pix_code TEXT NULL COMMENT 'Pix copia e cola',
  pix_image MEDIUMTEXT NULL COMMENT 'QR Code do Pix em PNG (base64), a Cielo só devolve na criação',
  pix_expires_at DATETIME(3) NULL,
  receipt_id CHAR(36) NULL COMMENT 'Recebimento gravado quando a Cielo confirmou',
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE KEY zangraf_cielo_payments_payment (payment_id),
  UNIQUE KEY zangraf_cielo_payments_merchant_order (merchant_order_id),
  KEY zangraf_cielo_payments_order (order_id, created_at),
  CHECK (kind IN ('credit','debit','pix')),
  CHECK (amount_cents > 0),
  FOREIGN KEY (order_id) REFERENCES zangraf_orders(id),
  FOREIGN KEY (user_id) REFERENCES `user`(id) ON DELETE SET NULL
) ENGINE=InnoDB;

