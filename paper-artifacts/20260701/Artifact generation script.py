#!/usr/bin/env python3
"""
make_figures.py -- publication figures for the dechaosbox paper.

Run on the VM from experiments/harness/ :   python3 make_figures.py
Reads results.csv (648-run) and, if present, results_large.csv (108-run large-model).
Writes 6 PNGs into ./figures/ . Read-only on the data; safe to re-run.

If matplotlib is missing:  pip install matplotlib --break-system-packages
"""
import csv, os, sys
from collections import Counter

# ---- dependency check (fail loudly, not cryptically) ----
try:
    import matplotlib
    matplotlib.use("Agg")               # no display needed
    import matplotlib.pyplot as plt
except ImportError:
    print("ERROR: matplotlib not installed. Run:")
    print("  pip install matplotlib --break-system-packages")
    sys.exit(1)

RESULTS = "results.csv"
RESULTS_LARGE = "results_large.csv"
if not os.path.exists(RESULTS):
    print(f"ERROR: {RESULTS} not found. Run from experiments/harness/.")
    sys.exit(1)

os.makedirs("figures", exist_ok=True)
rows = list(csv.DictReader(open(RESULTS)))

def num(r, k):
    v = r.get(k, "")
    try: return float(v)
    except (ValueError, TypeError): return None

# consistent, print-friendly palette
C_MAIN, C_ALT, C_MUTE, C_WARN = "#2E5496", "#8FAADC", "#BFBFBF", "#C55A11"

# ============ FIG 1: grounding rate per pipeline ============
def fig_grounding():
    order = [("rulebased","5","rulebased"),("microrca","5","microrca"),
             ("pure_llm","5","pure_llm"),("dechaosbox","1","dechaosbox k=1"),
             ("dechaosbox","3","dechaosbox k=3"),("dechaosbox","5","dechaosbox k=5")]
    labels, vals, colors = [], [], []
    for p,k,lab in order:
        sub=[r for r in rows if r["pipeline"]==p and r.get("rca_samples","")==k]
        ok=[r for r in sub if r.get("grounded") not in (None,"")]
        gt=sum(1 for r in ok if r["grounded"]=="True")
        pct=gt/len(ok)*100 if ok else 0
        labels.append(lab); vals.append(pct)
        if p=="pure_llm": colors.append(C_WARN)          # the 0% highlight
        elif p in ("rulebased","microrca"): colors.append(C_MUTE)  # trivial
        else: colors.append(C_MAIN)
    fig, ax = plt.subplots(figsize=(7,3.8))
    bars=ax.bar(labels, vals, color=colors)
    for b,v in zip(bars,vals):
        ax.text(b.get_x()+b.get_width()/2, v+1.5, f"{v:.0f}%", ha="center", fontsize=9)
    ax.set_ylabel("Grounded diagnoses (%)"); ax.set_ylim(0,108)
    ax.set_title("Grounding rate by pipeline (same LLM: pure_llm 0% vs dechaosbox 95-99%)", fontsize=10)
    ax.axhline(100, color="#DDDDDD", lw=0.8, zorder=0)
    plt.setp(ax.get_xticklabels(), rotation=20, ha="right", fontsize=9)
    ax.text(0.5,-0.42,"grey = non-LLM baselines (trivially grounded); orange = ungrounded LLM",
            transform=ax.transAxes, ha="center", fontsize=8, color="#666666")
    plt.tight_layout(); plt.savefig("figures/fig1_grounding_300dpi.png", dpi=300, bbox_inches="tight"); plt.savefig("figures/fig1_grounding.pdf", bbox_inches="tight")
    plt.close(); print("wrote figures/fig1_grounding.png")


fig_grounding()
