#!/bin/bash
# infra/scripts/rotate-secrets.sh
set -euo pipefail

echo "🔄 Rotating secrets..."

# New secrets generate করো
NEW_JWT=$(openssl rand -base64 48)
NEW_REFRESH=$(openssl rand -base64 48)

# Vault এ update করো
sudo docker exec -i \
  -e VAULT_ADDR='http://127.0.0.1:8200' \
  -e VAULT_TOKEN='dev-root-token' \
  dechaosbox-vault \
  vault kv put kv/dechaosbox/prod/jwt \
  secret="$NEW_JWT" \
  refresh_secret="$NEW_REFRESH" \
  rotated_at="$(date -Iseconds)"

echo "✅ JWT secrets rotated at $(date -Iseconds)"

# Production K8s rollout (production এ uncomment করবে)
# kubectl rollout restart deployment/api-gateway -n production
# kubectl rollout restart deployment/auth-service -n production

echo "⚠️  Services restart করো নতুন secrets নিতে!"
