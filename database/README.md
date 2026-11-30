# Preparação PostgreSQL

A conexão de banco ainda não foi fornecida. Não houve criação de banco nem execução de migrações contra dados reais.

1. Escolha um PostgreSQL local ou gerenciado. Configure DATABASE_URL, BETTER_AUTH_SECRET e BETTER_AUTH_URL em .env.local, nunca no chat.
2. Execute npm run db:auth para migrar as tabelas de autenticação, após revisar a conexão e o banco de destino. A CLI oficial poderá pedir confirmação.
3. Execute npm run db:init para criar as tabelas comerciais. O banco inicia sem produtos; cadastre o catálogo pela administração.
4. Crie sua conta pela aplicação. Um operador do banco deve inserir seu user_id em zangraf_admins. O cadastro público não concede acesso administrativo.
5. Valide cadastro, login, logout, isolamento dos pedidos e edição do catálogo antes de ativar para usuários reais.

As tabelas de produtos, projetos, pedidos e eventos de pagamento estão preparadas. Os preços ficam em centavos e devem ser validados no servidor. Itens de pedido preservam uma cópia das opções e do preço. O checkout permanece bloqueado sem regras oficiais, frete e provedor escolhido.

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
