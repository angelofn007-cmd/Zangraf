# Arquivos no Cloudflare R2 e tarefas automáticas

## Arquivos
- Bucket privado `zangraf-arquivos`. Variáveis `R2_*` no `.env` do servidor (veja `.env.example`).
- O CORS do bucket precisa liberar `PUT` com os cabeçalhos `content-type` e `if-none-match` para o endereço do site.
- Arquivos do antigo Vercel Blob: `node scripts/copiar-blob-para-r2.mjs` (não apaga nada e confere cada cópia).

## Envio à produção (a cada 10 minutos)
Continua os envios grandes e tenta de novo os que falharam (erro espera 20 horas). Com o site na porta 3000 do servidor:

1. Defina `CRON_SECRET` (use `openssl rand -hex 32`) no `.env` e reinicie o site.
2. Crie `/root/zangraf-cron.conf` e rode `sudo chmod 600 /root/zangraf-cron.conf`:

```
header = "Authorization: Bearer SUA_SENHA"
url = "http://127.0.0.1:3000/api/cron/producao"
silent
show-error
fail
max-time = 310
```

3. `sudo crontab -e`:

```
*/10 * * * * curl -K /root/zangraf-cron.conf >> /var/log/zangraf-cron.log 2>&1
```

## Limpeza (todo dia)
- Pedido não pago 7 dias depois de salvo (rascunho ou aguardando pagamento), sem recebimento, sem OS e sem Pix ou cartão tentado no último dia: vira cancelado e some de Meus pedidos. Roda mesmo sem o R2 configurado.
- Rascunho parado há 30 dias, sem pagamento: vira cancelado.
- Pedido cancelado há 7 dias, sem pagamento nem OS: os JPGs saem do R2. **Não dá para desfazer.**
- Pedido pago, em produção ou enviado nunca é limpo.

Crie `/root/zangraf-limpeza.conf` igual ao de cima, trocando a `url` por `http://127.0.0.1:3000/api/cron/limpeza`.
**Antes de ligar**, use a url com `?simular=1`: mostra quantos pedidos e arquivos seriam limpos, sem mudar nada.

```
0 6 * * * curl -K /root/zangraf-limpeza.conf >> /var/log/zangraf-cron.log 2>&1
```
`LIMPEZA_ARQUIVOS=nao` no `.env` desliga.
