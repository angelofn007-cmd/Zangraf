# Arquivos no Cloudflare R2 e tarefa diária

## Arquivos
- Bucket privado `zangraf-arquivos`. Variáveis `R2_*` no `.env` do servidor (veja `.env.example`).
- O CORS do bucket precisa liberar `PUT` com os cabeçalhos `content-type` e `if-none-match` para o endereço do site.
- Arquivos do antigo Vercel Blob: `node scripts/copiar-blob-para-r2.mjs` (não apaga nada e confere cada cópia).

## Tarefa diária
Tenta de novo os envios à produção que falharam. Com o site na porta 3000 do servidor:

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

3. `sudo crontab -e`, com o servidor em UTC (8h de Brasília):

```
0 11 * * * curl -K /root/zangraf-cron.conf >> /var/log/zangraf-cron.log 2>&1
```
