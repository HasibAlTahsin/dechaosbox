#!/bin/bash
# ============================================================
# dechaosbox k-ablation campaign — atomic, resumable, single-command.
# 6 effective pipelines × 36 scenarios × 3 reps = 648 runs.
#   baseline:    rulebased, pure_llm, microrca         (RCA_SAMPLES irrelevant)
#   k-ablation:  dechaosbox × RCA_SAMPLES ∈ {1,3,5}
# Run:  bash run_campaign.sh
# Resumable: re-run after any crash; k-aware skip continues where it stopped.
# ============================================================
set -u
cd "$(dirname "$0")" || exit 1

export PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin

log() { echo "[$(date +%H:%M:%S)] $*"; }

# --- resilient port-forward keepers (auto-restart on die) ---
start_keepers() {
  pkill -f pf-keeper 2>/dev/null; sleep 1
  cat > /tmp/pf-keeper.sh <<'EOF'
#!/bin/bash
while true; do kubectl port-forward -n production svc/ai-engine 3006:3006 >/dev/null 2>&1; sleep 1; done
EOF
  cat > /tmp/pf-keeper-prom.sh <<'EOF'
#!/bin/bash
while true; do kubectl port-forward -n production svc/prometheus 9090:9090 >/dev/null 2>&1; sleep 1; done
EOF
  chmod +x /tmp/pf-keeper.sh /tmp/pf-keeper-prom.sh
  nohup /tmp/pf-keeper.sh >/dev/null 2>&1 &
  nohup /tmp/pf-keeper-prom.sh >/dev/null 2>&1 &
  sleep 8
}

# --- switch ai-engine config, wait for full readiness, re-settle PF ---
switch_engine() {
  local mode="$1" ksamples="$2"
  log "switching ai-engine -> PIPELINE_MODE=$mode RCA_SAMPLES=$ksamples"
  kubectl set env deploy/ai-engine -n production PIPELINE_MODE="$mode" RCA_SAMPLES="$ksamples" >/dev/null 2>&1
  kubectl rollout status deploy/ai-engine -n production --timeout=180s >/dev/null 2>&1
  sleep 15                      # pod fully ready (avoids empty-RCA)
  pkill -f pf-keeper.sh 2>/dev/null; sleep 1
  nohup /tmp/pf-keeper.sh >/dev/null 2>&1 &
  sleep 10                      # PF settle
}

run_batch() {  # mode  ksamples
  local mode="$1" ksamples="$2"
  switch_engine "$mode" "$ksamples"
  log "=== BATCH mode=$mode k=$ksamples ==="
  PIPELINE_MODE="$mode" RCA_SAMPLES="$ksamples" REPS=3 python3 run_experiments.py 2>&1 | tail -40
  log "=== batch done: mode=$mode k=$ksamples | rows now: $(wc -l < results.csv) ==="
}

log "CAMPAIGN START — 6 effective pipelines × 36 scenarios × 3 reps = 648 runs"
start_keepers

# --- baseline pipelines (k irrelevant; pin RCA_SAMPLES=5 for consistency) ---
run_batch rulebased 5
run_batch pure_llm  5
run_batch microrca  5

# --- k-ablation on dechaosbox ---
run_batch dechaosbox 1
run_batch dechaosbox 3
run_batch dechaosbox 5

# --- restore default ---
kubectl set env deploy/ai-engine -n production PIPELINE_MODE=dechaosbox RCA_SAMPLES=5 >/dev/null 2>&1
pkill -f pf-keeper 2>/dev/null

log "CAMPAIGN COMPLETE — total rows: $(wc -l < results.csv)"
echo "per-pipeline / per-k breakdown:"
python3 - <<'PY'
import csv
from collections import Counter
rows=list(csv.DictReader(open('results.csv')))
print(f"  total data rows: {len(rows)}")
key=lambda r:(r['pipeline'], r.get('rca_samples',''))
for (p,k),n in sorted(Counter(key(r) for r in rows).items()):
    print(f"  {p:11} k={k:2}  {n} runs")
PY
