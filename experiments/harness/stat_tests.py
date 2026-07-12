#!/usr/bin/env python3
"""
stat_tests.py -- statistical significance tests on dechaosbox results.csv
Run:  python3 stat_tests.py results.csv
Needs: pip install scipy numpy pandas  (--break-system-packages if PEP-668)

Computes, ON YOUR REAL DATA (nothing invented):
  1. Grounding: pure_llm vs dechaosbox -- Fisher exact / chi-square (proportions)
  2. MTTR: pairwise Mann-Whitney U (non-parametric, distributions not normal)
  3. Escalation across k -- chi-square trend
  4. Bootstrap 95% CIs for grounding rate and median MTTR per pipeline
  5. Effect sizes (Cliff's delta for MTTR)

Report whatever it prints; if a test is not meaningful (e.g. 0% vs 99% grounding),
the script says so -- an extreme separation makes p-values almost tautological,
and that is itself an honest thing to report.
"""
import sys, numpy as np, pandas as pd
from scipy import stats

if len(sys.argv) < 2:
    print("usage: python3 stat_tests.py results.csv"); sys.exit(1)

df = pd.read_csv(sys.argv[1])
# normalize boolean-ish columns (CSV uses True/False capitalized)
for col in ['grounded','autoExecuted','escalated']:
    if col in df.columns:
        df[col] = df[col].astype(str).str.strip().str.lower().map(
            {'true':True,'false':False}).fillna(False).astype(bool)

def sub(pipe, k=None):
    m = df['pipeline']==pipe
    if k is not None and 'rca_samples' in df.columns:
        m &= (df['rca_samples']==k)
    return df[m]

print("="*70)
print("1. GROUNDING RATE: pure_llm vs dechaosbox (Fisher exact test)")
print("   NOTE: grounding is computed over triggerOk=True rows only -- you cannot")
print("   ground an RCA for a fault that never triggered. This matches the paper's")
print("   95-99% figures (the honest denominator).")
print("="*70)
pl = sub('pure_llm'); dc = sub('dechaosbox')
if 'triggerOk' in df.columns:
    tg = df['triggerOk'].astype(str).str.strip().str.lower().map({'true':True,'false':False}).fillna(False)
    pl = pl[tg.loc[pl.index]]; dc = dc[tg.loc[dc.index]]
if len(pl) and len(dc):
    a = int(dc['grounded'].sum()); b = int((~dc['grounded']).sum())
    c = int(pl['grounded'].sum());  d = int((~pl['grounded']).sum())
    print(f"  dechaosbox grounded {a}/{a+b} ({100*a/(a+b):.1f}%)  [triggerOk rows]")
    print(f"  pure_llm   grounded {c}/{c+d} ({100*c/(c+d):.1f}%)  [triggerOk rows]")
    try:
        odds, p = stats.fisher_exact([[a,b],[c,d]])
        print(f"  Fisher exact p = {p:.3e}")
        if p < 1e-6:
            print("  NOTE: separation is near-total; p is essentially 0. Report the")
            print("        proportions and CI (below); the p-value here is tautological.")
    except Exception as e:
        print("  (fisher failed:", e, ")")

print()
print("="*70)
print("2. MTTR (mttr_5pct): pairwise Mann-Whitney U + Cliff's delta")
print("="*70)
def cliffs_delta(x, y):
    x = np.asarray(x); y = np.asarray(y)
    gt = sum((xi > y).sum() for xi in x); lt = sum((xi < y).sum() for xi in x)
    return (gt - lt) / (len(x)*len(y))
pipes = ['rulebased','pure_llm','microrca','dechaosbox']
col = 'mttr_5pct'
data = {p: sub(p)[col].dropna().values for p in pipes if len(sub(p))}
for i in range(len(pipes)):
    for j in range(i+1, len(pipes)):
        pi, pj = pipes[i], pipes[j]
        if pi in data and pj in data and len(data[pi]) and len(data[pj]):
            try:
                u, p = stats.mannwhitneyu(data[pi], data[pj], alternative='two-sided')
                d = cliffs_delta(data[pi], data[pj])
                print(f"  {pi:11s} vs {pj:11s}: U={u:.0f}  p={p:.3e}  Cliff's d={d:+.3f}")
            except Exception as e:
                print(f"  {pi} vs {pj}: failed ({e})")

print()
print("="*70)
print("3. ESCALATION across k (chi-square test of independence)")
print("="*70)
if 'rca_samples' in df.columns:
    dck = df[df['pipeline']=='dechaosbox']
    tab = pd.crosstab(dck['rca_samples'], dck['escalated'])
    print(tab)
    try:
        chi2, p, dof, _ = stats.chi2_contingency(tab)
        print(f"  chi2={chi2:.2f}  dof={dof}  p={p:.3e}")
    except Exception as e:
        print("  (chi2 failed:", e, ")")

print()
print("="*70)
print("4. BOOTSTRAP 95% CI (10000 resamples)")
print("="*70)
def boot_ci(x, stat=np.median, n=10000):
    x = np.asarray(x)
    if len(x)==0: return (float('nan'),float('nan'))
    bs = [stat(np.random.choice(x, len(x), replace=True)) for _ in range(n)]
    return np.percentile(bs, 2.5), np.percentile(bs, 97.5)
for p in pipes:
    s = sub(p)
    if len(s):
        g = s['grounded'].astype(float).values
        lo_g, hi_g = boot_ci(g, np.mean)
        m = s[col].dropna().values
        lo_m, hi_m = boot_ci(m, np.median)
        print(f"  {p:11s}: grounding {100*g.mean():.1f}% [{100*lo_g:.1f}, {100*hi_g:.1f}]"
              f"  | median MTTR {np.median(m) if len(m) else float('nan'):.1f}s "
              f"[{lo_m:.1f}, {hi_m:.1f}]")

print()
print("Done. Paste this whole output back; I'll help you write it up honestly.")
print("Remember: where separation is extreme (grounding), report proportions+CI,")
print("not a p-value theatre. Where it's close (MTTR), the U-test and Cliff's d matter.")
