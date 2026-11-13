#!/usr/bin/env bash
# Backup database Supabase (schema public) ke file .sql.
# Pakai: SUPABASE_DB_URL='postgresql://postgres.<ref>:PASSWORD@...pooler.supabase.com:5432/postgres' ./scripts/backup-db.sh
# Gunakan Session pooler (port 5432) dari Dashboard -> Connect.
set -euo pipefail
: "${SUPABASE_DB_URL:?Isi SUPABASE_DB_URL dengan connection string Session pooler}"
OUT="${1:-$HOME/backups/maxisteel-$(date +%F-%H%M).sql}"
mkdir -p "$(dirname "$OUT")"
PGDUMP=/usr/lib/postgresql/17/bin/pg_dump; [ -x "$PGDUMP" ] || PGDUMP=pg_dump
"$PGDUMP" "$SUPABASE_DB_URL" --schema=public --no-owner --no-privileges -f "$OUT"
chmod 600 "$OUT"
echo "Backup selesai: $OUT ($(du -h "$OUT" | cut -f1))"
grep -c '^COPY ' "$OUT" | xargs echo "Jumlah tabel berisi data (COPY):"
