#!/usr/bin/env python3
"""
theta_sweep.py  --  post-hoc analysis for the dechaosbox k-ablation campaign.

Run AFTER the campaign finishes:   python3 theta_sweep.py

It is READ-ONLY (only reads results.csv) so it cannot disturb a running campaign,
but you should run it after k=5 completes so the numbers are final.

Outputs, in order:
  1. per-pipeline / per-k grounding rate          (the core novelty)
  2. k-ablation trend (agreement, R, escalation)  (self-consistency effect)
  3. RCA category diversity per pipeline
  4. theta-sweep with FOUR-LAYER decomposition (risk / non-actionable /
     hard-block / grounding): only the risk layer depends on theta; the floor
     comes from the model declining to act, HARD_BLOCK actions and grounding
     failures, which theta cannot remove.
  5. MTTR summary per pipeline
"""
import csv, os, sys, statistics
from collections import Counter, defaultdict

CSV = sys.argv[1] if len(sys.argv) > 1 else 'results.csv'
if not os.path.exists(CSV):
    print(f"ERROR: {CSV} not found. Run from experiments/harness/ or pass the path.")
    sys.exit(1)

# HARD_BLOCK: copied verbatim from services/ai-engine/src/risk/risk.service.ts
HARD_BLOCK = {'ROLLBACK_DEPLOY', 'DELETE_USER_DATA', 'RBAC_CHANGE'}

rows = list(csv.DictReader(open(CSV)))
def num(r, k):
    v = r.get(k, '')
    try: return float(v)
    except (ValueError, TypeError): return None

print("=" * 68)
print(f"dechaosbox k-ablation analysis   source={CSV}   total rows={len(rows)}")
print("=" * 68)

# ---------- 1. per-pipeline / per-k grounding ----------
print("\n## 1. Grounding rate (the dual-verification novelty)")
print(f"{'pipeline':12} {'k':>2} {'n':>4} {'rca_ok':>7} {'grounded%':>10}")
cells = [('rulebased','5'),('pure_llm','5'),('microrca','5'),
         ('dechaosbox','1'),('dechaosbox','3'),('dechaosbox','5')]
for p, k in cells:
    sub = [r for r in rows if r['pipeline']==p and r.get('rca_samples','')==k]
    ok  = [r for r in sub if r.get('grounded') not in (None,'')]
    gt  = sum(1 for r in ok if r['grounded']=='True')
    gr  = f"{gt/len(ok)*100:.0f}%" if ok else "-"
    print(f"{p:12} {k:>2} {len(sub):>4} {len(ok):>7} {gr:>10}")

# ---------- 2. k-ablation trend ----------
print("\n## 2. k-ablation trend (self-consistency effect on uncertainty)")
print(f"{'k':>2} {'n':>4} {'mean_agree':>11} {'mean_R':>8} {'escal%':>7} {'grounded%':>10}")
for k in ['1','3','5']:
    sub = [r for r in rows if r['pipeline']=='dechaosbox' and r.get('rca_samples','')==k]
    ag  = [num(r,'agreement') for r in sub if num(r,'agreement') is not None]
    R   = [num(r,'R') for r in sub if num(r,'R') is not None]
    esc = [r for r in sub if r.get('escalated') in ('True','False')]
    e   = sum(1 for r in esc if r['escalated']=='True')
    ok  = [r for r in sub if r.get('grounded') not in (None,'')]
    gt  = sum(1 for r in ok if r['grounded']=='True')
    if not sub: 
        print(f"{k:>2}  (no rows yet)"); continue
    ma = f"{sum(ag)/len(ag):.2f}" if ag else "-"
    mr = f"{sum(R)/len(R):.3f}" if R else "-"
    ep = f"{e/len(esc)*100:.0f}%" if esc else "-"
    gp = f"{gt/len(ok)*100:.0f}%" if ok else "-"
    print(f"{k:>2} {len(sub):>4} {ma:>11} {mr:>8} {ep:>7} {gp:>10}")

# ---------- 3. category diversity ----------
print("\n## 3. RCA category diversity")
for p in ['rulebased','microrca','pure_llm','dechaosbox']:
    sub = [r for r in rows if r['pipeline']==p and r.get('rcaCategory')]
    c = Counter(r['rcaCategory'] for r in sub)
    print(f"  {p:12} ({len(c)} categories) {dict(c)}")

# ---------- 4. THREE-LAYER theta sweep (the honest sensitivity analysis) ----------
print("\n## 4. theta-sweep on dechaosbox k=5  (escalation decomposed)")
sweep_rows = [r for r in rows if r['pipeline']=='dechaosbox'
              and r.get('rca_samples')=='5' and num(r,'R') is not None]
if len(sweep_rows) < 20:
    print(f"  (only {len(sweep_rows)} k=5 rows, falling back to ALL dechaosbox rows)")
    sweep_rows = [r for r in rows if r['pipeline']=='dechaosbox' and num(r,'R') is not None]
n = len(sweep_rows)
# Deployed decision rule (matches the CSV's own autoExecuted column):
#   auto = grounded AND actionable AND not HARD_BLOCK AND R <= theta
# "actionable" excludes the model's own HUMAN_ESCALATION / NO_ACTION outputs.
# (An earlier version omitted the actionable test and over-counted autonomy.)
NON_ACTIONABLE = {'HUMAN_ESCALATION', 'NO_ACTION'}
print(f"  n={n} runs.  auto = grounded AND actionable AND not HARD_BLOCK AND R<=theta")
print(f"  {'theta':>6} {'escal%':>7} {'auto%':>6}   {'risk':>5} {'non-act':>7} {'hardblk':>7} {'ground':>6}   (share of total)")
for th in [0.0,0.1,0.2,0.25,0.3,0.35,0.4,0.45,0.5,0.6,0.7,0.8,0.9,1.0]:
    auto=risk_e=na_e=hb_e=gf_e=0
    for r in sweep_rows:
        R = num(r,'R'); grounded = r.get('grounded')=='True'
        act = r.get('recommendedAction','')
        if grounded and act not in NON_ACTIONABLE and act not in HARD_BLOCK and R <= th:
            auto += 1
        elif act in NON_ACTIONABLE:     na_e += 1   # the model declined to act
        elif not grounded:              gf_e += 1
        elif act in HARD_BLOCK:         hb_e += 1
        else:                           risk_e += 1
    esc = risk_e + na_e + hb_e + gf_e
    print(f"  {th:>6.2f} {esc/n*100:>6.0f}% {auto/n*100:>5.0f}%   "
          f"{risk_e/n*100:>4.0f}% {na_e/n*100:>6.0f}% {hb_e/n*100:>6.0f}% {gf_e/n*100:>5.0f}%")
print("  -> only the risk layer depends on theta; the model's own non-actionable output,")
print("     the hard-block floor and grounding failures are theta-independent.")
# self-check: at the deployed theta, this rule must reproduce the logged decisions
TH0 = 0.30
mism = sum(1 for r in sweep_rows
           if (r.get('grounded')=='True' and r.get('recommendedAction','') not in NON_ACTIONABLE
               and r.get('recommendedAction','') not in HARD_BLOCK and num(r,'R') <= TH0)
              != (r.get('autoExecuted')=='True'))
print(f"  self-check vs logged autoExecuted at theta={TH0}: {mism} mismatches")

# ---------- 5. MTTR summary ----------
print("\n## 5. MTTR (mttr_5pct) median per pipeline")
for p in ['rulebased','pure_llm','microrca','dechaosbox']:
    vals = sorted(num(r,'mttr_5pct') for r in rows
                  if r['pipeline']==p and num(r,'mttr_5pct') is not None)
    if vals:
        # true median (average of the two middle values when n is even).
        # An earlier version used vals[n//2], the upper-middle value, which on the
        # bimodal rulebased distribution (54 fast + 54 slow runs) returned the
        # slowest cluster's minimum, 96.9 s, instead of the median, 55.8 s.
        med = statistics.median(vals)
        print(f"  {p:12} n={len(vals):>3}  median={med:>6.1f}s")
print("\n(done)")
