#!/bin/sh
set -e
export PGPASSWORD="${POSTGRES_PASSWORD:?POSTGRES_PASSWORD is required}"
for f in $(ls /migrations/*.sql 2>/dev/null | sort); do
  echo "Running $f"
  psql -h "${POSTGRES_HOST:-postgres}" -p "${POSTGRES_PORT:-5432}" -U "${POSTGRES_USER}" -d "${POSTGRES_DB}" -v ON_ERROR_STOP=1 -f "$f"
done
echo "Migrations finished."
