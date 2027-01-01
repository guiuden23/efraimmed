#!/usr/bin/env bash
# Executar em máquina de backup confiável. PostgreSQL 17+ e age.
set -euo pipefail
umask 077
: "${DATABASE_URL:?Configure a conexão direta/pooler sessão em variável protegida; nunca no código}"
: "${AGE_RECIPIENT:?Informe a chave pública age do responsável pelo backup}"
: "${BACKUP_DIR:?Informe um diretório privado, em armazenamento externo seguro}"
command -v pg_dump >/dev/null; command -v age >/dev/null
mkdir -p "$BACKUP_DIR"
stamp="$(date -u +%Y%m%dT%H%M%SZ)"
out="$BACKUP_DIR/efraimmed-$stamp.dump.age"
tmp="$(mktemp "$BACKUP_DIR/.efraimmed-$stamp-XXXXXX")"
trap 'rm -f "$tmp"' EXIT
# Não grava dump sem criptografia em disco. Segredos Vault exigem procedimento separado de recuperação.
PGDATABASE="$DATABASE_URL" PGSSLMODE=require pg_dump --format=custom --no-owner --no-acl --schema=public --schema=private --schema=whatsapp_private --schema=auth --schema=storage | age -r "$AGE_RECIPIENT" -o "$tmp"
test -s "$tmp"
mv "$tmp" "$out"
sha256sum "$out" > "$out.sha256"
printf 'Backup criptografado gerado: %s\n' "$out"
