BEGIN;
-- Integração com a produção (API de Diagramação / SAX). Idempotente: pode rodar várias vezes.

-- Produto do site ↔ códigos de produto do SAX (lâmina, capa e estojo opcional).
-- site_product_id é o id do produto do site, ou "<id>@<gramatura>" para uma gramatura específica.
CREATE TABLE IF NOT EXISTS zangraf_sax_product_map (
 site_product_id text PRIMARY KEY,
 lamina_codigo integer NOT NULL CHECK (lamina_codigo > 0),
 capa_codigo integer CHECK (capa_codigo > 0),
 estojo_codigo integer CHECK (estojo_codigo > 0),
 -- 'por_lamina': quantidade = lâminas × álbuns; 'por_album': 1 por álbum (a validar com a produção).
 lamina_quantidade text NOT NULL DEFAULT 'por_lamina' CHECK (lamina_quantidade IN ('por_lamina','por_album')),
 -- Dimensões trazidas do GET /produtos/<codigo> e o resultado da conferência com o modelo do site.
 snapshot jsonb,
 checked_at timestamptz,
 updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE zangraf_sax_product_map ADD COLUMN IF NOT EXISTS lamina_quantidade text NOT NULL DEFAULT 'por_lamina';

-- OS gerada no SAX para cada pedido do site.
ALTER TABLE zangraf_orders ADD COLUMN IF NOT EXISTS sax_os integer;
ALTER TABLE zangraf_orders ADD COLUMN IF NOT EXISTS sax_pedido_id integer;
ALTER TABLE zangraf_orders ADD COLUMN IF NOT EXISTS sax_status text;
ALTER TABLE zangraf_orders ADD COLUMN IF NOT EXISTS sax_synced_at timestamptz;
ALTER TABLE zangraf_orders ADD COLUMN IF NOT EXISTS sax_error text;
CREATE INDEX IF NOT EXISTS zangraf_orders_sax_os ON zangraf_orders(sax_os) WHERE sax_os IS NOT NULL;
CREATE INDEX IF NOT EXISTS zangraf_orders_sax_pedido ON zangraf_orders(sax_pedido_id) WHERE sax_pedido_id IS NOT NULL;

-- Trilha de auditoria das chamadas à produção (sem tokens nem dados pessoais completos).
CREATE TABLE IF NOT EXISTS zangraf_sax_log (
 id bigserial PRIMARY KEY,
 at timestamptz NOT NULL DEFAULT now(),
 action text NOT NULL,
 target text,
 ok boolean NOT NULL,
 status integer,
 message text
);
CREATE INDEX IF NOT EXISTS zangraf_sax_log_at ON zangraf_sax_log(at DESC);

-- Avisos recebidos da produção (webhook). A produção não reenvia: guardamos tudo como chegou.
CREATE TABLE IF NOT EXISTS zangraf_sax_webhooks (
 id bigserial PRIMARY KEY,
 received_at timestamptz NOT NULL DEFAULT now(),
 payload jsonb NOT NULL
);
CREATE INDEX IF NOT EXISTS zangraf_sax_webhooks_received ON zangraf_sax_webhooks(received_at DESC);
COMMIT;
