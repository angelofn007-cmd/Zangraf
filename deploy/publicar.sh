#!/usr/bin/env bash
# Publica a versão mais nova do ramo mysql-sax. Rode: sudo /srv/zangraf/publicar.sh
# Monta numa pasta nova e só troca no fim: se a montagem falhar, o site atual continua no ar.
# Se a versão nova não abrir, volta para a anterior (o banco não volta: use o backup feito aqui).
set -euo pipefail
BASE=/srv/zangraf
REPO=${REPO:-git@github.com:angelofn007-cmd/Zangraf.git}
BRANCH=${BRANCH:-mysql-sax}
NEW="$BASE/releases/$(date +%Y%m%d-%H%M%S)"
run() { sudo -H -u zangraf "$@"; }

test -s "$BASE/shared/.env" || { echo "Falta $BASE/shared/.env"; exit 1; }
run git clone --quiet --depth 1 --branch "$BRANCH" "$REPO" "$NEW"
run ln -s "$BASE/shared/.env" "$NEW/.env"
cd "$NEW"
run corepack pnpm install --frozen-lockfile
# Primeira instalação: a montagem lê o banco, então as tabelas precisam existir antes.
[ -e "$BASE/current" ] || run node --env-file=.env scripts/prepare-db.mjs
run corepack pnpm build
"$BASE/backup.sh"
run node --env-file=.env scripts/prepare-db.mjs

OLD=$(readlink "$BASE/current" 2>/dev/null || true)
ln -sfn "$NEW" "$BASE/current"
systemctl restart zangraf
for _ in $(seq 1 30); do
  if curl -fsS -o /dev/null --max-time 5 http://127.0.0.1:3000/albuns; then
    echo "No ar: $NEW"
    ls -1dt "$BASE"/releases/*/ | tail -n +4 | while read -r dir; do
      [ "$(readlink -f "$dir")" = "$(readlink -f "$BASE/current")" ] || rm -rf -- "$dir"
    done
    exit 0
  fi
  sleep 2
done
echo "A versão nova não abriu."
if [ -n "$OLD" ]; then ln -sfn "$OLD" "$BASE/current"; systemctl restart zangraf; echo "Voltei para $OLD"; fi
exit 1
