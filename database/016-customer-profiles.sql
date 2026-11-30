BEGIN;
-- Cadastro completo do cliente ("login com certificado"): os dados que a API de produção (SAX) pede para cadastrar o cliente.
-- A conta primária (só e-mail e senha) basta para diagramar; este cadastro é pedido antes do frete e do pagamento.
-- O perfil é "certificado" quando certified_at não é nulo (todos os campos obrigatórios do tipo estão válidos).
CREATE TABLE IF NOT EXISTS zangraf_customer_profiles (
 user_id text PRIMARY KEY REFERENCES "user"(id) ON DELETE CASCADE,
 kind text NOT NULL CHECK (kind IN ('F','J')),
 document text NOT NULL, -- CPF (F) ou CNPJ (J), só dígitos
 name text,
 email text,
 phone text,
 cep text, -- só dígitos
 street text,
 number text,
 complement text,
 district text,
 city text,
 state char(2),
 certified_at timestamptz,
 sax_client_id integer,
 sax_synced_at timestamptz,
 sax_error text,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS zangraf_customer_profiles_document ON zangraf_customer_profiles(kind,document);
CREATE INDEX IF NOT EXISTS zangraf_customer_profiles_certified ON zangraf_customer_profiles(certified_at);
COMMIT;
