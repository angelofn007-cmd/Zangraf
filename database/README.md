# Banco de dados (PostgreSQL)

## Como a estrutura é preparada

- **Na Vercel (produção):** o comando de build é `pnpm build:vercel`, que roda `node scripts/prepare-db.mjs` antes de `next build --webpack`. Esse script migra as tabelas de autenticação (better-auth), aplica as migrações desta pasta, importa o catálogo inicial uma única vez e, se as variáveis transitórias existirem, cria o primeiro administrador.
- **Localmente:** configure `DATABASE_URL`, `BETTER_AUTH_SECRET` e `BETTER_AUTH_URL` em `.env.local` (nunca no chat ou no Git) e rode:
  1. `pnpm db:auth` — tabelas de autenticação;
  2. `pnpm db:init` — migrações desta pasta (mesmas regras da publicação).

## Regra das migrações

- Cada arquivo `NNN-descricao.sql` roda **uma única vez**. O registro fica na tabela `zangraf_migrations(name, applied_at)`.
- Cada arquivo roda dentro de uma transação, junto com o seu registro: se der erro, nada dele fica aplicado e a publicação falha.
- `BEGIN;`/`COMMIT;` em linhas soltas são ignorados (a transação é aberta pelo script). Não use comandos que não rodam em transação (ex.: `CREATE INDEX CONCURRENTLY`).
- **Arquivos novos começam em 016** e seguem a numeração. Nunca edite nem renomeie um arquivo já publicado: corrija com um arquivo novo.
- Bancos que já existiam antes de `zangraf_migrations` (produção) tiveram 001–015 executados pelas publicações anteriores. Na primeira execução, se `zangraf_products` já existe, esses arquivos são só marcados como aplicados, sem rodar de novo.
- Mesmo rodando uma vez só, prefira SQL idempotente (`IF NOT EXISTS`, marcadores em `zangraf_settings`) por segurança.

## Acesso administrativo

Crie sua conta pela aplicação. O primeiro administrador pode ser criado na publicação com `ADMIN_BOOTSTRAP_EMAIL` e `ADMIN_BOOTSTRAP_PASSWORD` (remova as variáveis depois). O cadastro público não concede acesso administrativo.

Os preços ficam em centavos e são validados no servidor. Itens de pedido preservam uma cópia das opções e do preço.
