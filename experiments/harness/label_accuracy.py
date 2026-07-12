#!/usr/bin/env python3
"""
label_accuracy.py -- ground-truth labeling + accuracy for dechaosbox categories.

Run on the VM:  python3 label_accuracy.py
Reads results.csv (and results_large.csv if present).
Assigns an expected root-cause category per fault type, then reports:
  - strict accuracy  : predicted == primary expected category
  - lenient accuracy : predicted in the acceptable set (symptom-defensible)
Both are reported because fault->category is not one-to-one (a CPU hog and a
slow dependency share a latency signature), so a single-label ground truth
would understate a symptom-defensible prediction.
"""
import csv, os
from collections import Counter, defaultdict

RESULTS = "results.csv"
RESULTS_LARGE = "results_large.csv"

# fault -> (primary root-cause category, {acceptable symptom-defensible set})
GT = {
    "pod-kill":    ("INFRA",      {"INFRA", "TRAFFIC", "DEPENDENCY"}),
    "net-latency": ("DEPENDENCY", {"DEPENDENCY", "RESOURCE", "TRAFFIC"}),
    "net-loss":    ("DEPENDENCY", {"DEPENDENCY", "TRAFFIC"}),
    "stress-cpu":  ("RESOURCE",   {"RESOURCE", "DEPENDENCY", "CODE_BUG"}),
    "stress-mem":  ("RESOURCE",   {"RESOURCE", "CODE_BUG", "DEPENDENCY"}),
    "http-abort":  ("CODE_BUG",   {"CODE_BUG", "DEPENDENCY", "CONFIG"}),
}

def score(rows, label):
    # only rows with a real predicted category (exclude UNKNOWN / empty)
    graded = [r for r in rows
              if r.get("fault") in GT
              and r.get("rcaCategory") not in (None, "", "UNKNOWN")]
    unknown = sum(1 for r in rows if r.get("rcaCategory") == "UNKNOWN")
    empty   = sum(1 for r in rows if r.get("rcaCategory") in (None, ""))
    strict = lenient = 0
    per_fault = defaultdict(lambda: [0, 0, 0])  # fault -> [n, strict, lenient]
    for r in graded:
        f = r["fault"]; pred = r["rcaCategory"]
        primary, ok_set = GT[f]
        per_fault[f][0] += 1
        if pred == primary:
            strict += 1; per_fault[f][1] += 1
        if pred in ok_set:
            lenient += 1; per_fault[f][2] += 1
    n = len(graded)
    print(f"\n=== {label} ===")
    print(f"graded (has category): {n}   UNKNOWN: {unknown}   empty: {empty}")
    if n:
        print(f"STRICT  accuracy (== primary):      {strict}/{n} = {strict/n:.3f}")
        print(f"LENIENT accuracy (in acceptable set): {lenient}/{n} = {lenient/n:.3f}")
        print("per-fault (n / strict / lenient):")
        for f in sorted(per_fault):
            cnt, s, l = per_fault[f]
            print(f"  {f:12s} n={cnt:3d}  strict={s/cnt:.2f}  lenient={l/cnt:.2f}  (primary={GT[f][0]})")

if __name__ == "__main__":
    if not os.path.exists(RESULTS):
        print(f"ERROR: {RESULTS} not found. Run from experiments/harness/.")
        raise SystemExit(1)

    rows = list(csv.DictReader(open(RESULTS)))
    # small-model dechaosbox, k=3 (matches large for comparison), plus all-k view
    dech_k3 = [r for r in rows if r["pipeline"] == "dechaosbox" and r.get("rca_samples") == "3"]
    dech_all = [r for r in rows if r["pipeline"] == "dechaosbox"]
    score(dech_k3,  "dechaosbox k=3 (mistral-small)")
    score(dech_all, "dechaosbox all-k (mistral-small)")

    if os.path.exists(RESULTS_LARGE):
        large = list(csv.DictReader(open(RESULTS_LARGE)))
        score(large, "dechaosbox k=3 (mistral-LARGE)")

    print("\n--- how to read this ---")
    print("STRICT is a hard single-label test; LENIENT credits symptom-defensible")
    print("categories. The gap between them quantifies fault<->category ambiguity.")
    print("Report BOTH in the paper; do not cherry-pick lenient.")
