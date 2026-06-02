#!/bin/bash
# dechaosbox — Automated PostgreSQL backup (k8s)
set -euo pipefail

NAMESPACE="production"
DB_USER="dev"
DB_NAME="dechaosbox"
BACKUP_DIR="$HOME/dechaosbox-backups"
RETENTION_DAYS=15
TIMESTAMP=$(date +%Y%m%d_%H%M%S)

mkdir -p "$BACKUP_DIR"

# postgres pod খুঁজে বের করা
POD=$(kubectl get pods -n "$NAMESPACE" -l app=postgres -o jsonpath='{.items[0].metadata.name}')
if [ -z "$POD" ]; then
  echo "❌ postgres pod পাওয়া যায়নি"
  exit 1
fi

echo "📦 Backing up $DB_NAME from pod $POD..."
BACKUP_FILE="$BACKUP_DIR/dechaosbox_${TIMESTAMP}.sql"

# pg_dump চালিয়ে host-এ সেভ
kubectl exec -n "$NAMESPACE" "$POD" -- pg_dump -U "$DB_USER" "$DB_NAME" > "$BACKUP_FILE"

# gzip compress
gzip "$BACKUP_FILE"
echo "✅ Backup saved: ${BACKUP_FILE}.gz ($(du -h ${BACKUP_FILE}.gz | cut -f1))"

# পুরোনো backup cleanup (RETENTION_DAYS-এর বেশি)
find "$BACKUP_DIR" -name "dechaosbox_*.sql.gz" -mtime +$RETENTION_DAYS -delete
echo "🧹 Cleaned backups older than $RETENTION_DAYS days"
echo "📂 Current backups:"
ls -lh "$BACKUP_DIR"/dechaosbox_*.sql.gz 2>/dev/null | tail -5
