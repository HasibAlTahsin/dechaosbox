#!/usr/bin/env python3
"""
Reframed grounding figure (fig1b). The original fig1 plotted all four pipelines' grounded=True rate
side by side, which is misleading: rulebased/microrca are "grounded" only trivially (deterministic /
metrics-only, no LLM claim to verify), so their 0.97 makes dechaosbox's 0.83 look worse than it is.

The honest story is the LLM head-to-head: pure_llm and dechaosbox use the SAME LLM; the only difference
is that dechaosbox verifies the LLM's numeric claims against live PromQL. That contrast is 0% vs 83%.

This figure makes that explicit: LLM pipelines grouped and highlighted, non-LLM baselines greyed and
labelled "(trivially grounded — no LLM claim to verify)".
"""
import json, os
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt

S = json.load(open(os.path.join(os.path.dirname(__file__), 'analysis_summary.json')))
order = ['rulebased', 'microrca', 'pure_llm', 'dechaosbox']   # baselines left, LLM pair right
rates = [S[p]['grounded_rate'] for p in order]
is_llm = {'rulebased': False, 'microrca': False, 'pure_llm': True, 'dechaosbox': True}
colors = ['#c9c9c9' if not is_llm[p] else ('#e07a5f' if p == 'pure_llm' else '#3d5a80') for p in order]

fig, ax = plt.subplots(figsize=(7.2, 4.4))
bars = ax.bar(range(len(order)), rates, color=colors, width=0.62)
ax.set_xticks(range(len(order)))
ax.set_xticklabels(order)
ax.set_ylabel('grounded=True rate')
ax.set_ylim(0, 1.12)
ax.set_title('Grounding verification rate — the dual-verification novelty')

for i, (b, v) in enumerate(zip(bars, rates)):
    ax.text(b.get_x() + b.get_width() / 2, v + 0.02, f"{v:.2f}", ha='center', fontsize=10, fontweight='bold')

# group separator + labels
ax.axvline(1.5, color='#bbbbbb', linestyle='--', linewidth=1)
ax.text(0.5, 1.05, 'non-LLM baselines\n(trivially grounded)', ha='center', va='center',
        fontsize=8.5, color='#666')
ax.text(2.5, 1.05, 'same LLM —\ngrounding is the only difference', ha='center', va='center',
        fontsize=8.5, color='#333', fontweight='bold')

# the headline arrow: pure_llm 0.00 -> dechaosbox 0.83
ax.annotate('', xy=(3, 0.83), xytext=(2, 0.04),
            arrowprops=dict(arrowstyle='->', color='#3d5a80', lw=1.6))
ax.text(2.25, 0.40, '+83 pts\nfrom verifying\nLLM claims', ha='center', fontsize=8.5,
        color='#3d5a80', fontweight='bold')

plt.tight_layout()
out = os.path.join(os.path.dirname(__file__), 'fig1b_grounding_reframed.png')
plt.savefig(out, dpi=150)
print('[written]', out)
