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

<!-- ===================== Integração com a produção (seção mantida à parte) ===================== -->

## Integração com a produção

O site conversa com a "API de Diagramação – Zangraf" (sistema da produção / SAX) para cadastrar clientes, gerar a OS de cada pedido com os códigos de lâmina e capa corretos, acompanhar a diagramação no servidor e receber avisos de mudança de situação. Sem configuração, tudo continua funcionando e a administração mostra "Produção não conectada".

Variáveis de ambiente (veja também `.env.example`; nunca registre valores reais no repositório):

| Variável | Para que serve |
| --- | --- |
| `PRODUCAO_API_URL` | Endereço da API, ex.: `https://producao.exemplo.com.br:1500`. Com `http://` o token trafega sem criptografia: a administração mostra um aviso. |
| `PRODUCAO_API_TOKEN` | Token de acesso cadastrado na produção (Cadastros > Acessos a API). Começa com `zgf_`, não expira e é ligado a **um** cliente do SAX. Tem prioridade sobre o login. |
| `PRODUCAO_API_EMAIL` / `PRODUCAO_API_SENHA` | Alternativa ao token: login de um usuário da produção. O site pede um JWT (`POST /token`, válido por 30 min), guarda em memória, renova antes de vencer e repete uma vez se receber 401. O e-mail também é usado no teste de conexão (`GET /usuario/perfil`). |
| `PRODUCAO_CLIENTE_PADRAO` | Opcional. Código do cliente no SAX usado na OS quando o cliente do site não tem cadastro certificado (útil com token `zgf_`, que só cria OS para o próprio cliente). |
| `PRODUCAO_WEBHOOK_SECRET` | Segredo (16+ caracteres aleatórios) que protege `POST /api/producao/webhook?chave=<segredo>`. Sem ele, o webhook fica desligado. |

Migração `017-producao.sql` (idempotente): `zangraf_sax_product_map` (produto do site ↔ códigos de lâmina/capa/estojo do SAX, com a conferência de medidas), colunas `sax_os`, `sax_pedido_id`, `sax_status`, `sax_synced_at`, `sax_error` em `zangraf_orders`, `zangraf_sax_log` (trilha das chamadas, sem tokens) e `zangraf_sax_webhooks` (avisos recebidos como chegaram). Os campos `sax_*` do cliente ficam em `zangraf_customer_profiles` (migração 016).

Fluxo: na aba **Produção**, associe cada produto do site aos códigos do SAX e use "Conferir medidas" (compara `GET /produtos/<codigo>` com o modelo de impressão do diagramador). Na aba **Clientes**, envie ao SAX os cadastros certificados. Em **Pedidos**, "Gerar OS" chama `POST /os` com `chave_integracao` = id do pedido: repetir o envio nunca cria outra OS. O envio das fotos da diagramação por FTP ainda não foi implementado (veja `src/lib/server/producao/ftp.ts`).
