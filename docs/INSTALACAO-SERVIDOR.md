# Instalar o site no servidor (Ubuntu 24.04)

Feito por quem tem acesso de administrador (sudo). Troque `ENDERECO` pelo endereço provisório (ex.: `novo.zangraf.com.br`).
Senhas e chaves nunca vão para o chat nem para o GitHub.

## 1. Programas
Node.js 24, MySQL 8.0.19 ou mais novo, nginx, git, certbot e curl. Confira:
`node -v` · `mysql --version` · `nginx -v` · `git --version` · `certbot --version`
Node.js 24 precisa estar em `/usr/bin/node`. Ative o pnpm: `sudo corepack enable`.

Firewall: abra 80 e 443 para todos e a 22 só para a equipe. Deixe a 3306 (MySQL) e a 3000 fechadas.

## 2. Banco
```sql
CREATE DATABASE zangraf CHARACTER SET utf8mb4;
CREATE USER 'zangraf'@'localhost' IDENTIFIED BY 'SENHA_FORTE';
GRANT ALL PRIVILEGES ON zangraf.* TO 'zangraf'@'localhost';
```
Senha só com letras e números evita problema no endereço do banco. Crie `/root/zangraf-mysql.cnf` e rode `sudo chmod 600` nele:
```
[client]
user=zangraf
password=SENHA_FORTE
```

## 3. Pastas e usuário
```
sudo useradd --system --create-home --shell /usr/sbin/nologin zangraf
sudo mkdir -p /srv/zangraf/releases /srv/zangraf/shared
sudo chown -R zangraf:zangraf /srv/zangraf/releases /srv/zangraf/shared
```
Acesso ao GitHub, só de leitura: `sudo -H -u zangraf ssh-keygen -t ed25519 -f /home/zangraf/.ssh/id_ed25519 -N ''`.
Cadastre o conteúdo do arquivo `.pub` em GitHub → repositório → Settings → Deploy keys, **sem** "Allow write access".
Depois: `sudo -H -u zangraf ssh -T git@github.com` e confira a impressão digital com a publicada pelo GitHub.

Copie da pasta `deploy/` do projeto:
- `publicar.sh` e `backup.sh` para `/srv/zangraf/` (dono root, `chmod 700`)
- `zangraf.service` para `/etc/systemd/system/`
- `nginx.conf` para `/etc/nginx/sites-available/zangraf`

## 4. Configuração
Crie `/srv/zangraf/shared/.env` a partir do `.env.example` (dono zangraf, `chmod 600`):

| Variável | Valor |
|---|---|
| `DATABASE_URL` | `mysql://zangraf:SENHA_FORTE@127.0.0.1:3306/zangraf` |
| `BETTER_AUTH_SECRET` | Vai copiar contas do site antigo? O mesmo valor de lá. Senão, um novo: `openssl rand -hex 32` |
| `BETTER_AUTH_URL` | `https://ENDERECO` |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | os mesmos de hoje |
| `R2_...` | as quatro linhas do R2 |
| `CRON_SECRET`, `PRODUCAO_WEBHOOK_SECRET` | um `openssl rand -hex 32` para cada |
| `DATABASE_CONEXOES` | `30` |
| `ARQUIVOS_LIMITE_GB` | `2000` (teto de todos os clientes no R2) |
| `PRODUCAO_ENVIO_AUTOMATICO` | `nao` até o teste com a produção |
| `PRODUCAO_...` | deixar vazio até a Zangraf passar a API e o FTP |

- **Google Cloud:** acrescente a origem `https://ENDERECO` e o retorno `https://ENDERECO/api/auth/callback/google`.
- **Cloudflare R2:** acrescente `https://ENDERECO` em AllowedOrigins do CORS, senão o envio dos JPGs falha.

## 5. Colocar no ar
```
sudo systemctl daemon-reload && sudo systemctl enable zangraf
sudo /srv/zangraf/publicar.sh
sudo ln -s /etc/nginx/sites-available/zangraf /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
sudo certbot --nginx -d ENDERECO
```
O `publicar.sh` cria as tabelas e o catálogo. **Se for copiar os dados do site antigo**, siga o passo 3 de
[LANCAMENTO-MYSQL.md](LANCAMENTO-MYSQL.md) antes de liberar o endereço para outras pessoas.

## 6. Tarefas diárias
Configure a tarefa da produção ([R2-E-CRON.md](R2-E-CRON.md)) só depois de receber a API e o FTP. Backup, em `sudo crontab -e`:
```
30 6 * * * /srv/zangraf/backup.sh >> /var/log/zangraf-backup.log 2>&1
```
O horário é UTC (3h30 em Brasília). Guarde também uma cópia **fora do servidor** e teste a restauração em outro banco:
`zcat ARQUIVO.sql.gz | mysql --defaults-extra-file=... banco_de_teste`

## 7. Conferir
- Abrir `https://ENDERECO`, criar conta, entrar com Google e montar um álbum até "Pedido recebido!".
- `sudo reboot` e ver se o site volta sozinho.
- Erros do site: `sudo journalctl -u zangraf -n 100`.

## 8. Trocar para o domínio definitivo
1. Crie os registros do domínio para o IP do servidor (não mexa nos registros de e-mail, MX e TXT).
2. Ponha `zangraf.com.br` e `www.zangraf.com.br` no `server_name` e rode o certbot para os dois.
3. Mude `BETTER_AUTH_URL` para `https://www.zangraf.com.br`, reinicie (`sudo systemctl restart zangraf`) e faça `zangraf.com.br` redirecionar para o `www`.
4. Acrescente o endereço no Google Cloud. No R2 ele já está liberado.
5. O `robots.txt` e o `sitemap.xml` passam a valer sozinhos: no endereço provisório, o Google fica bloqueado.
