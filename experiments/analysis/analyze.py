#!/usr/bin/env python3
"""
dechaosbox campaign analysis — Part C.
Reads experiments/harness/results.csv (the real campaign output) and produces:
  - per-pipeline summary (grounding rate, escalation rate, category diversity, MTTR, latency, tokens)
  - Mann-Whitney U + Cliff's Delta for dechaosbox vs each baseline, on MTTR and decisionLatency
  - a written stats report (analysis_report.txt) and a machine-readable analysis_summary.json

NO fabrication: empty/timeout rows are reported as such and excluded only where a metric is genuinely
missing (e.g. an empty RCA category cannot count toward category diversity). Timeout rows ARE kept for
the MTTR distribution because the MTTR was really measured; they are flagged in the report.

Usage:
  python3 analyze.py /path/to/results.csv        # defaults to ../harness/results.csv
"""
import sys, os, csv, json, math
from collections import Counter, defaultdict

try:
    from scipy.stats import mannwhitneyu
    HAVE_SCIPY = True
except Exception:
    HAVE_SCIPY = False

PIPELINES = ['rulebased', 'pure_llm', 'microrca', 'dechaosbox']
BASELINES = ['rulebased', 'pure_llm', 'microrca']     # dechaosbox is the system under test

def load(path):
    with open(path) as f:
        return list(csv.DictReader(f))

def fnum(x):
    try:
        return float(x)
    except (TypeError, ValueError):
        return None

def cliffs_delta(a, b):
    """Cliff's delta: P(a>b) - P(a<b). Range [-1,1]. |d|: <.147 negligible, <.33 small, <.474 medium, else large."""
    a = [x for x in a if x is not None]
    b = [x for x in b if x is not None]
    if not a or not b:
        return None, 'n/a'
    gt = lt = 0
    for x in a:
        for y in b:
            if x > y: gt += 1
            elif x < y: lt += 1
    d = (gt - lt) / (len(a) * len(b))
    ad = abs(d)
    mag = ('negligible' if ad < 0.147 else 'small' if ad < 0.33
           else 'medium' if ad < 0.474 else 'large')
    return d, mag

def summarize(rows):
    out = {}
    for p in PIPELINES:
        pr = [r for r in rows if r['pipeline'] == p]
        n = len(pr)
        non_empty = [r for r in pr if r.get('rcaCategory')]
        grounded_true = sum(1 for r in pr if r.get('grounded') == 'True')
        grounded_false = sum(1 for r in pr if r.get('grounded') == 'False')
        escalated = sum(1 for r in pr if r.get('escalated') == 'True')
        empty = sum(1 for r in pr if not r.get('rcaCategory'))
        cats = Counter(r['rcaCategory'] for r in non_empty)
        mttr = [fnum(r.get('mttr_5pct')) for r in pr]
        mttr = [x for x in mttr if x is not None]
        lat = [fnum(r.get('decisionLatencyMs')) for r in pr]
        lat = [x for x in lat if x is not None]
        tok = [fnum(r.get('llmCostTokens')) for r in pr]
        tok = [x for x in tok if x is not None]
        out[p] = {
            'n': n,
            'grounded_true': grounded_true,
            'grounded_false': grounded_false,
            'grounded_rate': round(grounded_true / n, 3) if n else None,
            'escalation_rate': round(escalated / n, 3) if n else None,
            'empty_timeout': empty,
            'category_diversity': len(cats),
            'categories': dict(cats),
            'mttr5_median': round(median(mttr), 2) if mttr else None,
            'mttr5_mean': round(sum(mttr) / len(mttr), 2) if mttr else None,
            'latency_median_ms': round(median(lat), 1) if lat else None,
            'tokens_mean': round(sum(tok) / len(tok), 1) if tok else None,
            '_mttr': mttr, '_lat': lat,
        }
    return out

def median(xs):
    s = sorted(xs)
    n = len(s)
    if n == 0: return None
    return s[n // 2] if n % 2 else (s[n // 2 - 1] + s[n // 2]) / 2

def mw_test(a, b):
    a = [x for x in a if x is not None]
    b = [x for x in b if x is not None]
    if not HAVE_SCIPY or len(a) < 3 or len(b) < 3:
        return None, None
    try:
        u, pval = mannwhitneyu(a, b, alternative='two-sided')
        return float(u), float(pval)
    except Exception:
        return None, None

def main():
    path = sys.argv[1] if len(sys.argv) > 1 else os.path.join(
        os.path.dirname(__file__), '..', 'harness', 'results.csv')
    rows = load(path)
    summ = summarize(rows)

    lines = []
    def w(s=''):
        lines.append(s)

    w("=" * 70)
    w("dechaosbox CAMPAIGN ANALYSIS — Part C")
    w(f"source: {os.path.abspath(path)}   total rows: {len(rows)}")
    w("=" * 70)

    w("\n## Per-pipeline summary")
    hdr = f"{'pipeline':11} {'n':>3} {'grnd%':>6} {'esc%':>6} {'empty':>6} {'#cat':>5} {'mttr5_med':>10} {'lat_med_ms':>11} {'tok_mean':>9}"
    w(hdr); w('-' * len(hdr))
    for p in PIPELINES:
        s = summ[p]
        w(f"{p:11} {s['n']:>3} {fmt(s['grounded_rate']):>6} {fmt(s['escalation_rate']):>6} "
          f"{s['empty_timeout']:>6} {s['category_diversity']:>5} {fmt(s['mttr5_median']):>10} "
          f"{fmt(s['latency_median_ms']):>11} {fmt(s['tokens_mean']):>9}")

    w("\n## RCA category distribution")
    for p in PIPELINES:
        w(f"  {p:11} {summ[p]['categories']}")

    w("\n## Grounding contrast (the dual-verification novelty)")
    w("  pure_llm performs NO grounding verification; dechaosbox verifies LLM numeric claims against live PromQL.")
    for p in PIPELINES:
        s = summ[p]
        w(f"  {p:11} grounded=True {s['grounded_true']:>2}/{s['n']}  grounded=False {s['grounded_false']:>2}")

    w("\n## Mann-Whitney U + Cliff's Delta: dechaosbox vs each baseline")
    w("  (two-sided; effect-size magnitude in brackets)")
    stats_json = {}
    for metric, key in [('MTTR (mttr_5pct)', '_mttr'), ('decisionLatencyMs', '_lat')]:
        w(f"\n  Metric: {metric}")
        dech = summ['dechaosbox'][key]
        for b in BASELINES:
            base = summ[b][key]
            u, pval = mw_test(dech, base)
            d, mag = cliffs_delta(dech, base)
            pstr = f"p={pval:.4g}" if pval is not None else "p=n/a"
            dstr = f"delta={d:+.3f} [{mag}]" if d is not None else "delta=n/a"
            sig = ' *' if (pval is not None and pval < 0.05) else ''
            w(f"    dechaosbox vs {b:11} U={fmt(u):>8}  {pstr:14} {dstr}{sig}")
            stats_json[f"{metric}__dechaosbox_vs_{b}"] = {
                'U': u, 'p_value': pval, 'cliffs_delta': d, 'magnitude': mag,
                'n_dechaosbox': len([x for x in dech if x is not None]),
                'n_baseline': len([x for x in base if x is not None]),
            }

    w("\n## Honesty notes (for Threats to Validity)")
    total_empty = sum(summ[p]['empty_timeout'] for p in PIPELINES)
    w(f"  - {total_empty}/{len(rows)} runs returned an empty RCA (trigger exceeded the 300s timeout under load,")
    w(f"    mostly slow-LLM pure_llm/dechaosbox runs and fast-recovering pod-kill s008). MTTR was still")
    w(f"    measured for these and is retained; the empty RCA category is excluded from category counts.")
    w(f"  - Reduced grid: 2 domains x 6 faults x intensity_level 3 x 3 reps (single-node VM constraint).")
    w(f"  - grounded=True for rulebased/microrca is trivial (deterministic / metrics-only); the meaningful")
    w(f"    grounding contrast is pure_llm (no verification, grounded=False) vs dechaosbox (verified).")

    report = "\n".join(lines)
    print(report)
    with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'analysis_report.txt'), 'w') as f:
        f.write(report + "\n")
    # machine-readable
    js = {p: {k: v for k, v in summ[p].items() if not k.startswith('_')} for p in PIPELINES}
    js['_tests'] = stats_json
    js['_meta'] = {'total_rows': len(rows), 'source': os.path.abspath(path), 'scipy': HAVE_SCIPY}
    with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'analysis_summary.json'), 'w') as f:
        json.dump(js, f, indent=2)
    print("\n[written] analysis_report.txt  +  analysis_summary.json")

def fmt(x):
    return '—' if x is None else (f"{x:.3f}" if isinstance(x, float) and abs(x) < 1000 else str(x))

if __name__ == '__main__':
    main()
