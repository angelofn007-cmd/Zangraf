# Lançamento: site no MySQL próprio + conexão com a produção da Zangraf

Este é o roteiro para tirar o banco do site da nuvem atual e colocá-lo num MySQL de vocês,
e para ligar o envio dos pedidos à produção (API + FTP). O código já está pronto no ramo `mysql-sax`.
Cada passo diz quem faz e como conferir.

## Como fica depois da mudança

| Parte | Onde fica | O que guarda |
|---|---|---|
| Site (código) | Vercel | Nada. Só roda as páginas e o diagramador. |
| Banco de dados | MySQL de vocês (hospedagem do domínio) | Contas, cadastros, pedidos, pagamentos, OS, situação, histórico e o caminho de cada JPG |
| JPGs de impressão | Cópia temporária (Vercel Blob) até o pagamento → FTP da produção | 1 JPG da capa + 1 JPG por lâmina aberta, no tamanho exato com sangria |
| Produção | Servidor XKey (API da Zangraf) | Cliente, OS, OP, faturamento e envio |

O caminho de um pedido:

1. O cliente monta o álbum e envia o pedido. Os JPGs finais ficam na cópia temporária; o banco guarda o caminho de cada um.
2. A equipe lança o pagamento no admin. Quando o valor fecha, o pedido vira **Pago**.
3. **Na mesma hora**, o site confere de novo o pagamento no banco, cadastra o cliente na produção, cria a OS,
   envia os JPGs ao FTP (conferindo medida, tamanho e SHA-256 de cada um), registra o envio e apaga a cópia temporária.
   O pedido vira **Em produção**.
4. A produção avisa o site (webhook) a cada etapa: OS criada → Em produção → Faturado → Enviado (com rastreio).
   O cliente acompanha em "Meus pedidos"; a equipe acompanha e corrige no admin.

Se algo falhar no passo 3 (FTP fora do ar, por exemplo), o admin mostra o motivo, tem o botão **Tentar de novo**,
e uma rotina diária tenta sozinha. Nada é enviado duas vezes.

## Proteções contra burla do pagamento

- Só um administrador logado ou a própria Cielo registram pagamento. Nada que venha do cliente (comprovante, link, tela alterada) marca um pedido como pago.
- Pagamento pela Cielo: o valor cobrado sai do banco do site (saldo do pedido), nunca do navegador. O site só dá o pedido
  como pago depois de **consultar a Cielo** (situação 2 = pago); o aviso da Cielo serve só para chamar essa consulta.
- O preço é recalculado no servidor quando o pedido é criado.
- Antes de enviar qualquer dado à produção, o site soma os recebimentos no banco e exige que cubram o total.
- A OS usa o número do pedido como chave: repetir o envio nunca cria outra OS.
- Um pedido só é enviado por um processo de cada vez.

---

## 1. Pedir à hospedagem do domínio (quem cuida do site atual da Zangraf)

- [ ] Um **banco MySQL novo**, só para o site, com **usuário e senha próprios** e todas as permissões nesse banco.
- [ ] **MySQL 8.0.19 ou mais novo.** MariaDB não serve.
- [ ] **Acesso remoto liberado para qualquer IP** (no cPanel: "MySQL remoto", host `%`). O site roda na Vercel, que muda de IP.
- [ ] **Backup automático diário** do banco.
- [ ] Se possível, **SSL/TLS** no MySQL (conexão criptografada).
- [ ] Anotar: endereço do servidor, porta (normalmente 3306), nome do banco, usuário e senha.

O site atual da Zangraf não é afetado: é só mais um banco na mesma hospedagem.

## 2. Pedir à Zangraf (produção)

- [ ] **Token de integração** (`zgf_...`) e o **endereço oficial da API**.
- [ ] **Acesso ao FTP**: endereço, porta, usuário, senha, e se aceita FTPS (conexão criptografada).
- [ ] **Qual "tipo" usar** no `POST /upload_ftp/<id_item>/<tipo>` para lâmina pronta, e **qual corpo** essa rota espera.
      A documentação só detalha o tipo D. O site manda `{pasta, arquivos: [{nome, bytes, sha256}]}` com o tipo `P`; os dois são configuráveis.
- [ ] Se as respostas do `POST /os` e do `GET /os/<codigo>` trazem o **`id_item`** de cada produto.
      A pasta no FTP (`<OS>/<id_item>/<pasta>`) e o registro dependem dele. Sem ele, o envio para e explica o motivo.
- [ ] Se **criar a OS** (`POST /os`) também faz a produção mandar os avisos de situação (webhook).
      Se não fizer, o admin atualiza pelo botão "Atualizar pela OS" e pode mudar a situação à mão.

## 3. Dia da mudança

Os comandos rodam no Mac, na pasta do projeto. As senhas **nunca** vão para o chat nem para o GitHub:
ficam num arquivo `.env.lancamento` (ignorado pelo Git), com estas linhas:

```
# MySQL novo (da hospedagem)
DATABASE_URL=mysql://USUARIO:SENHA@SERVIDOR:3306/BANCO?ssl=true
# Banco atual do site (Vercel → Settings → Environment Variables → DATABASE_URL de Production)
ORIGEM_POSTGRES_URL=postgres://...
# Os mesmos valores que estão na Vercel hoje
BETTER_AUTH_SECRET=...
BETTER_AUTH_URL=https://endereco-do-site
```

1. **Conferir o servidor** (não grava nada):
   `node --env-file=.env.lancamento scripts/verificar-mysql.mjs`
   Precisa terminar com "✔ Serve para o site". Se aparecer ✖, a mensagem diz o que pedir à hospedagem.
2. **Criar as tabelas** no MySQL novo:
   `node --env-file=.env.lancamento scripts/prepare-db.mjs`
3. **Ensaio da cópia** (não grava nada; mostra quantas linhas de cada tabela serão copiadas):
   `node --env-file=.env.lancamento scripts/copiar-postgres-para-mysql.mjs`
4. Escolher um horário de pouco movimento. **Copiar de verdade**:
   `node --env-file=.env.lancamento scripts/copiar-postgres-para-mysql.mjs --executar`
   A cópia é feita de uma vez. Se algo falhar, nada fica pela metade. No fim, ela confere a quantidade de linhas e as ligações entre as tabelas.
   O banco atual não é alterado: continua como cópia de segurança.
5. **Na Vercel** (Settings → Environment Variables, ambiente Production), trocar ou acrescentar:

   | Variável | Valor |
   |---|---|
   | `DATABASE_URL` | a URL do MySQL novo (a mesma do `.env.lancamento`) |
   | `PRODUCAO_API_URL`, `PRODUCAO_API_TOKEN` | o endereço e o token da Zangraf |
   | `PRODUCAO_WEBHOOK_SECRET` | 32 caracteres aleatórios (gerados na hora) |
   | `PRODUCAO_FTP_HOST`, `PRODUCAO_FTP_PORTA`, `PRODUCAO_FTP_USUARIO`, `PRODUCAO_FTP_SENHA` | o acesso ao FTP |
   | `PRODUCAO_FTP_SEGURANCA` | `explicita` (padrão); `nenhuma` só se o FTP não aceitar FTPS |
   | `PRODUCAO_FTP_TIPO`, `PRODUCAO_FTP_PASTA` | pasta do pedido, padrão `{os}`; dentro dela vão `<tamanho>/CAPA/001.jpg` e `<tamanho>/MIOLO/001/001.jpg` |
   | `CRON_SECRET` | 32 caracteres aleatórios (a rotina diária de novas tentativas) |

6. **Publicar** o ramo `mysql-sax` no `main`. A Vercel publica e, na publicação, prepara o banco.
7. **Passar à Zangraf a URL do webhook**: `https://<site>/api/producao/webhook?chave=<PRODUCAO_WEBHOOK_SECRET>`

> **Atenção, pedidos já pagos:** pedidos que estiverem como **Pago** no momento da mudança (pagos e ainda não
> aprovados para produção) serão enviados à produção pela rotina diária. Se algum deles não deve ir
> (ex.: já foi mandado à Zangraf por fora), aprove-o para produção ou cancele antes da mudança.

## 4. Conferir depois de publicar

- [ ] Entrar com uma conta existente. Os clientes não precisam criar conta de novo.
- [ ] Admin → Produção: "Conectada", FTP "configurado", envio automático "ao confirmar o pagamento integral".
- [ ] Fazer um **pedido de teste pequeno**, lançar o pagamento e abrir **Ver acompanhamento**:
      os itens do checklist verdes, a OS gerada, "Entregue à produção" e os JPGs no FTP.
- [ ] Conferir com a Zangraf se os arquivos chegaram na pasta certa e com o nome certo (`24x34/CAPA/001.jpg`, `24x34/MIOLO/001/001.jpg`…).
- [ ] Em "Meus pedidos" (conta do cliente): situação e histórico aparecem.

## Pagamento pelo site (Cielo)

O cliente envia o pedido e paga na tela seguinte (ou em **Meus pedidos → Pagar agora**): Pix, crédito em até 5× sem juros
ou débito. Quando a Cielo confirma, o site lança o recebimento sozinho (referência `cielo:<PaymentId>`), o pedido vira
**Pago** e segue para a produção como se a equipe tivesse lançado o pagamento.

Para ligar:

1. Preencher no `.env` do servidor as variáveis `CIELO_*` (veja `.env.example`). Começar com `CIELO_AMBIENTE=sandbox`.
2. Pedir à Cielo: as chaves do **Silent Order Post** (formulário do cartão), as do **3DS 2.0** (débito) e a liberação do **Pix**.
3. No Site Cielo, cadastrar a URL de notificação `https://<site>/api/pagamento/cielo/notificacao` com o cabeçalho
   `X-Zangraf-Segredo: <CIELO_NOTIFICACAO_SEGREDO>`.
4. Testar no sandbox com cartões de teste (final 1 aprova, final 2 recusa). Depois trocar para `producao` e fazer
   um Pix de valor pequeno (o Pix não tem ambiente de teste).

Se um cliente pagar duas vezes (por exemplo, Pix e cartão no mesmo pedido), o segundo pagamento **não** é lançado:
fica no registro do admin como `cielo-pago-sem-saldo` para a equipe estornar no Site Cielo.

## Se der errado: como voltar

O banco antigo continua intacto. Na Vercel, volte o `DATABASE_URL` antigo e publique de novo a versão anterior do `main`.
Pedidos feitos depois da mudança ficam só no MySQL; nesse caso, fale com o desenvolvedor antes de voltar.

## Ajustes sem mexer no código

| Quero… | Variável |
|---|---|
| Enviar só pelo botão, não automático | `PRODUCAO_ENVIO_AUTOMATICO=nao` |
| Manter a cópia temporária dos JPGs depois da entrega | `PRODUCAO_APAGAR_TEMPORARIOS=nao` |
| Outra estrutura de pastas no FTP | `PRODUCAO_FTP_PASTA` (marcadores `{os}` `{pedido}`; o que vem dentro é fixo) |
| Chamar também o `/upload_ftp` | `PRODUCAO_FTP_REGISTRAR=sim` |
