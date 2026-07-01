#!/usr/bin/env python3
"""
dechaosbox campaign figures — Part C.
Reads results.csv and writes PNG figures to ./figures/:
  fig1_grounding_rate.png    - grounded=True rate per pipeline (the dual-verification headline)
  fig2_mttr_box.png          - MTTR (mttr_5pct) distribution per pipeline
  fig3_category_heatmap.png  - RCA category distribution per pipeline
  fig4_latency_tokens.png    - decision latency (median) and LLM token cost per pipeline

NO fabrication: bars/boxes are computed directly from the CSV. Timeout rows (empty rcaCategory but a
measured MTTR) are included in the MTTR plot and excluded from the category heatmap, matching analyze.py.

Usage:
  python3 figures.py /path/to/results.csv     # defaults to ../harness/results.csv
"""
import sys, os, csv
from collections import Counter, defaultdict

import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
import numpy as np

PIPELINES = ['rulebased', 'pure_llm', 'microrca', 'dechaosbox']
COLORS = {'rulebased': '#8c8c8c', 'pure_llm': '#e07a5f', 'microrca': '#81b29a', 'dechaosbox': '#3d5a80'}
ALL_CATS = ['N/A', 'INFRA', 'DEPENDENCY', 'CODE_BUG', 'RESOURCE', 'TRAFFIC', 'UNKNOWN']

def load(path):
    with open(path) as f:
        return list(csv.DictReader(f))

def fnum(x):
    try: return float(x)
    except: return None

def main():
    path = sys.argv[1] if len(sys.argv) > 1 else os.path.join(
        os.path.dirname(__file__), '..', 'harness', 'results.csv')
    rows = load(path)
    here = os.path.dirname(os.path.abspath(__file__))
    outdir = os.path.join(here, 'figures')
    os.makedirs(outdir, exist_ok=True)

    by = {p: [r for r in rows if r['pipeline'] == p] for p in PIPELINES}

    # ---- fig1: grounding rate ----
    rates = [sum(1 for r in by[p] if r.get('grounded') == 'True') / max(len(by[p]), 1) for p in PIPELINES]
    fig, ax = plt.subplots(figsize=(6, 4))
    bars = ax.bar(PIPELINES, rates, color=[COLORS[p] for p in PIPELINES])
    ax.set_ylabel('grounded=True rate'); ax.set_ylim(0, 1.05)
    ax.set_title('Grounding (dual-verification) rate by pipeline')
    for b, v in zip(bars, rates):
        ax.text(b.get_x() + b.get_width()/2, v + 0.02, f"{v:.2f}", ha='center', fontsize=9)
    ax.text(0.5, -0.18, 'pure_llm has no verification step -> grounded=False',
            transform=ax.transAxes, ha='center', fontsize=8, color='#666')
    plt.tight_layout(); plt.savefig(os.path.join(outdir, 'fig1_grounding_rate.png'), dpi=150); plt.close()

    # ---- fig2: MTTR box ----
    data = []
    for p in PIPELINES:
        vals = [fnum(r.get('mttr_5pct')) for r in by[p]]
        data.append([v for v in vals if v is not None])
    fig, ax = plt.subplots(figsize=(6, 4))
    try:
        bp = ax.boxplot(data, tick_labels=PIPELINES, patch_artist=True, showfliers=True)
    except TypeError:  # older matplotlib
        bp = ax.boxplot(data, labels=PIPELINES, patch_artist=True, showfliers=True)
    for patch, p in zip(bp['boxes'], PIPELINES):
        patch.set_facecolor(COLORS[p]); patch.set_alpha(0.7)
    ax.set_ylabel('MTTR (mttr_5pct, s)')
    ax.set_title('Mean-time-to-recovery distribution by pipeline')
    plt.tight_layout(); plt.savefig(os.path.join(outdir, 'fig2_mttr_box.png'), dpi=150); plt.close()

    # ---- fig3: category heatmap ----
    mat = np.zeros((len(PIPELINES), len(ALL_CATS)))
    for i, p in enumerate(PIPELINES):
        c = Counter(r['rcaCategory'] for r in by[p] if r.get('rcaCategory'))
        for j, cat in enumerate(ALL_CATS):
            mat[i, j] = c.get(cat, 0)
    fig, ax = plt.subplots(figsize=(8, 4))
    im = ax.imshow(mat, cmap='Blues', aspect='auto')
    ax.set_xticks(range(len(ALL_CATS))); ax.set_xticklabels(ALL_CATS, rotation=45, ha='right')
    ax.set_yticks(range(len(PIPELINES))); ax.set_yticklabels(PIPELINES)
    ax.set_title('RCA category distribution by pipeline (counts)')
    for i in range(len(PIPELINES)):
        for j in range(len(ALL_CATS)):
            if mat[i, j] > 0:
                ax.text(j, i, int(mat[i, j]), ha='center', va='center',
                        color='white' if mat[i, j] > mat.max()/2 else 'black', fontsize=9)
    fig.colorbar(im, ax=ax, label='count')
    plt.tight_layout(); plt.savefig(os.path.join(outdir, 'fig3_category_heatmap.png'), dpi=150); plt.close()

    # ---- fig4: latency + tokens ----
    lat_med = []
    tok_mean = []
    for p in PIPELINES:
        lat = [fnum(r.get('decisionLatencyMs')) for r in by[p]]; lat = [x for x in lat if x is not None]
        tok = [fnum(r.get('llmCostTokens')) for r in by[p]]; tok = [x for x in tok if x is not None]
        lat_med.append(np.median(lat)/1000 if lat else 0)   # seconds
        tok_mean.append(np.mean(tok) if tok else 0)
    fig, (ax1, ax2) = plt.subplots(1, 2, figsize=(10, 4))
    ax1.bar(PIPELINES, lat_med, color=[COLORS[p] for p in PIPELINES])
    ax1.set_ylabel('median decision latency (s)'); ax1.set_title('Decision latency'); ax1.tick_params(axis='x', rotation=30)
    ax2.bar(PIPELINES, tok_mean, color=[COLORS[p] for p in PIPELINES])
    ax2.set_ylabel('mean LLM tokens / run'); ax2.set_title('LLM token cost'); ax2.tick_params(axis='x', rotation=30)
    plt.tight_layout(); plt.savefig(os.path.join(outdir, 'fig4_latency_tokens.png'), dpi=150); plt.close()

    print(f"[written] 4 figures -> {outdir}/")
    for f in ['fig1_grounding_rate.png','fig2_mttr_box.png','fig3_category_heatmap.png','fig4_latency_tokens.png']:
        print(f"   {f}")

if __name__ == '__main__':
    main()
