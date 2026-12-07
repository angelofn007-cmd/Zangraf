-- Limites de tentativas que não dependem do IP (login por e-mail, cotação de frete por cliente).
-- bucket guarda só um resumo (sha-256) do e-mail ou o id do cliente, nunca o e-mail em texto.
CREATE TABLE IF NOT EXISTS zangraf_rate_limits (
  bucket VARCHAR(120) NOT NULL PRIMARY KEY,
  hits INT NOT NULL DEFAULT 0,
  window_start DATETIME(3) NOT NULL,
  KEY zangraf_rate_limits_window (window_start)
);
