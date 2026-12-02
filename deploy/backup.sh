#!/usr/bin/env bash
# Cópia do banco (guarda 14 dias). Login em /root/zangraf-mysql.cnf (chmod 600).
set -euo pipefail
umask 077
DIR=/var/backups/zangraf
BANCO=${BANCO:-zangraf}
mkdir -p "$DIR"
FILE="$DIR/$BANCO-$(date +%Y%m%d-%H%M%S).sql.gz"
mysqldump --defaults-extra-file=/root/zangraf-mysql.cnf --single-transaction --no-tablespaces --triggers "$BANCO" | gzip > "$FILE.parcial"
gzip -t "$FILE.parcial"
mv "$FILE.parcial" "$FILE"
find "$DIR" -name "$BANCO-*.sql.gz" -mtime +14 -delete
echo "Backup: $FILE"
