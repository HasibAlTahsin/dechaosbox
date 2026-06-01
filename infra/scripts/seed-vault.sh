#!/bin/bash
# infra/scripts/seed-vault.sh — Vault restart হলে secrets আবার বসায়
set -e
V="docker exec -i -e VAULT_ADDR=http://127.0.0.1:8200 -e VAULT_TOKEN=dev-root-token dechaosbox-vault vault"

$V secrets enable -path=kv kv-v2 2>/dev/null || echo "kv already enabled"
$V kv put kv/dechaosbox/prod/db url="postgresql://dev:hatfuckedup@pgbouncer:6543/dechaosbox" direct_url="postgresql://dev:hatfuckedup@postgres:5432/dechaosbox"
$V kv put kv/dechaosbox/prod/jwt secret="J57lGSwQb4+XljAzz+7/g9wrDLnBfuIyOvdkDbUpzUWNyDC7IHA6XTf3hngrNAfo" refresh_secret="kSd2h50huSQsJLFtV0mk8ctJZvuQbpY8CYsR2VA/R8Z3q/UIBR4dTou1cTe6kY6G"
$V kv put kv/dechaosbox/prod/redis url="redis://redis:6379"
$V kv put kv/dechaosbox/prod/nats url="nats://nats:4222"
echo "✅ Vault seeded"
$V kv list kv/dechaosbox/prod
