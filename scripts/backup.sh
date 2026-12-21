#!/usr/bin/env bash
# Copia cifrada de la base. Requiere pg_dump/pg_restore 17 y gpg.
# Uso: SUPABASE_DB_URL='postgresql://...' bash scripts/backup.sh carpeta-privada
# La URL (Session pooler) está en Supabase > Connect. No la guardes en el repositorio.
set -euo pipefail
: "${SUPABASE_DB_URL:?Falta SUPABASE_DB_URL}"
out="${1:?Indica una carpeta privada}"; mkdir -p "$out"; umask 077
tmp="$(mktemp)"; trap 'rm -f "$tmp"' EXIT
pg_dump "$SUPABASE_DB_URL" --format=custom --schema=public --schema=private --schema=auth --file="$tmp"
pg_restore --list "$tmp" | grep -q 'TABLE DATA public orders' || { echo "Copia incompleta"; exit 1; }
file="$out/b-one-$(date +%Y%m%d-%H%M).dump.gpg"
gpg --symmetric --cipher-algo AES256 --output "$file" "$tmp"
echo "Copia creada: $file"
