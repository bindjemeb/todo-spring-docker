#!/usr/bin/env bash
# ==============================================================================
# Sauvegarde compressée de PostgreSQL (rétention 14 jours) sur VPS OVHcloud
# Usage : bash deploy/ovh/backup-db.sh
# ==============================================================================
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$(cd "${SCRIPT_DIR}/../.." && pwd)"
ENV_FILE="${PROJECT_DIR}/.env.ovh"
BACKUP_DIR="/opt/backups/services-hub"
RETENTION_DAYS=14

if [[ -f "$ENV_FILE" ]]; then
  # shellcheck disable=SC1090
  source "$ENV_FILE"
fi

PG_DB="${POSTGRES_DB:-tododb}"
PG_USER="${POSTGRES_USER:-postgres}"
TIMESTAMP="$(date +%Y%m%d_%H%M%S)"
OUT_FILE="${BACKUP_DIR}/${PG_DB}_${TIMESTAMP}.sql.gz"

mkdir -p "$BACKUP_DIR"

echo "[$(date -Is)] Sauvegarde PostgreSQL (${PG_DB}) -> ${OUT_FILE}"
docker exec todo-postgres pg_dump -U "$PG_USER" "$PG_DB" | gzip > "$OUT_FILE"

# Supprime les sauvegardes de plus de 14 jours
find "$BACKUP_DIR" -type f -name "*.sql.gz" -mtime +${RETENTION_DAYS} -delete
echo "[$(date -Is)] Sauvegarde terminée ($(du -h "$OUT_FILE" | cut -f1))."
