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
    plt.tight_layout(); plt.savefig("figures/fig1_grounding.png", dpi=200, bbox_inches="tight")
    plt.close(); print("wrote figures/fig1_grounding.png")

# ============ FIG 2: k-ablation trend (agreement, R, escalation) ============
def fig_kablation():
    ks=["1","3","5"]; agree=[]; R=[]; esc=[]
    for k in ks:
        sub=[r for r in rows if r["pipeline"]=="dechaosbox" and r.get("rca_samples","")==k]
        a=[num(r,"agreement") for r in sub if num(r,"agreement") is not None]
        rr=[num(r,"R") for r in sub if num(r,"R") is not None]
        e=[r for r in sub if r.get("escalated") in ("True","False")]
        agree.append(sum(a)/len(a) if a else 0)
        R.append(sum(rr)/len(rr) if rr else 0)
        esc.append(sum(1 for r in e if r["escalated"]=="True")/len(e)*100 if e else 0)
    x=[1,3,5]
    fig, ax1 = plt.subplots(figsize=(6.5,4))
    ax1.plot(x, agree, "o-", color=C_MAIN, label="mean agreement (A)")
    ax1.plot(x, R, "s-", color=C_WARN, label="mean risk (R)")
    ax1.set_xlabel("k (self-consistency samples)"); ax1.set_ylabel("agreement / risk")
    ax1.set_xticks(x); ax1.set_ylim(0,1.05)
    ax2=ax1.twinx()
    ax2.plot(x, esc, "^--", color="#548235", label="escalation %")
    ax2.set_ylabel("escalation (%)"); ax2.set_ylim(0,100)
    l1,lab1=ax1.get_legend_handles_labels(); l2,lab2=ax2.get_legend_handles_labels()
    ax1.legend(l1+l2, lab1+lab2, loc="center right", fontsize=8)
    ax1.set_title("k-ablation: higher k lowers agreement, raises risk and escalation", fontsize=10)
    plt.tight_layout(); plt.savefig("figures/fig2_kablation.png", dpi=200, bbox_inches="tight")
    plt.close(); print("wrote figures/fig2_kablation.png")

# ============ FIG 3: theta-sweep, four-layer stacked ============
def fig_theta():
    HARD_BLOCK={"ROLLBACK_DEPLOY","DELETE_USER_DATA","RBAC_CHANGE"}
    sub=[r for r in rows if r["pipeline"]=="dechaosbox" and r.get("rca_samples")=="5" and num(r,"R") is not None]
    if len(sub)<20:
        sub=[r for r in rows if r["pipeline"]=="dechaosbox" and num(r,"R") is not None]
    thetas=[0.0,0.1,0.2,0.3,0.4,0.5,0.6,0.7,0.8,0.9,1.0]
    # deployed rule: auto = grounded AND actionable AND not HARD_BLOCK AND R<=theta
    NON_ACT={"HUMAN_ESCALATION","NO_ACTION"}
    risk=[]; na=[]; hb=[]; gr=[]; auto=[]
    n=len(sub)
    for th in thetas:
        a=re=ne=he=ge=0
        for r in sub:
            R=num(r,"R"); g=r.get("grounded")=="True"; act=r.get("recommendedAction","")
            if g and act not in NON_ACT and act not in HARD_BLOCK and R<=th: a+=1
            elif act in NON_ACT: ne+=1
            elif not g: ge+=1
            elif act in HARD_BLOCK: he+=1
            else: re+=1
        risk.append(re/n*100); na.append(ne/n*100); hb.append(he/n*100); gr.append(ge/n*100); auto.append(a/n*100)
    # styling matches the paper's Figure 5
    fig, ax = plt.subplots(figsize=(7,4))
    ax.stackplot(thetas, risk, na, hb, gr,
                 labels=["risk layer (tunable)","LLM non-actionable (HUMAN_ESCALATION / NO_ACTION)",
                         "hard-block floor","grounding floor"],
                 colors=["#3B6EA5", "#8C8C8C", "#D1701C", "#C9C9C9"])
    ax.plot(thetas, auto, "k--", lw=1.6, label="auto-executed %")
    ax.set_xlabel("theta"); ax.set_ylabel("share of runs (%)"); ax.set_ylim(0,100); ax.set_xlim(0,1)
    ax.set_title("Escalation decomposition vs theta (k=5): escalation is dominated by the\n"
                 "LLM declining to act, not by the safety layers", fontsize=10)
    ax.legend(loc="center left", fontsize=8)
    plt.tight_layout(); plt.savefig("figures/fig3_theta_sweep.png", dpi=200, bbox_inches="tight")
    plt.close(); print("wrote figures/fig3_theta_sweep.png")

# ============ FIG 4: small vs large (grounding, UNKNOWN, category) ============
def fig_small_vs_large():
    if not os.path.exists(RESULTS_LARGE):
        print("skip fig4: results_large.csv not found"); return
    large=list(csv.DictReader(open(RESULTS_LARGE)))
    small=[r for r in rows if r["pipeline"]=="dechaosbox" and r.get("rca_samples")=="3"]
    def gpct(rs):
        ok=[r for r in rs if r.get("grounded") not in (None,"")]
        return sum(1 for r in ok if r["grounded"]=="True")/len(ok)*100 if ok else 0
    def upct(rs):
        return sum(1 for r in rs if r.get("rcaCategory")=="UNKNOWN")/len(rs)*100 if rs else 0
    cats=["DEPENDENCY","INFRA","CODE_BUG","UNKNOWN","TRAFFIC","RESOURCE","CONFIG"]
    cs=Counter(r.get("rcaCategory") for r in small)
    cl=Counter(r.get("rcaCategory") for r in large)
    fig, (axL, axR) = plt.subplots(1,2, figsize=(11,4))
    # left: two summary metrics
    m=["Grounding %","UNKNOWN %"]; sv=[gpct(small),upct(small)]; lv=[gpct(large),upct(large)]
    x=range(len(m)); w=0.35
    axL.bar([i-w/2 for i in x], sv, w, label="mistral-small", color=C_MAIN)
    axL.bar([i+w/2 for i in x], lv, w, label="mistral-large", color=C_WARN)
    for i,v in enumerate(sv): axL.text(i-w/2, v+1, f"{v:.0f}", ha="center", fontsize=8)
    for i,v in enumerate(lv): axL.text(i+w/2, v+1, f"{v:.0f}", ha="center", fontsize=8)
    axL.set_xticks(list(x)); axL.set_xticklabels(m); axL.set_ylim(0,110)
    axL.set_ylabel("%"); axL.legend(fontsize=8)
    axL.set_title("Reliability: small vs large (nearly identical)", fontsize=10)
    # right: category distribution (the honest caveat)
    xs=range(len(cats))
    axR.bar([i-w/2 for i in xs], [cs.get(c,0) for c in cats], w, label="mistral-small", color=C_MAIN)
    axR.bar([i+w/2 for i in xs], [cl.get(c,0) for c in cats], w, label="mistral-large", color=C_WARN)
    axR.set_xticks(list(xs)); axR.set_xticklabels(cats, rotation=35, ha="right", fontsize=8)
    axR.set_ylabel("count"); axR.legend(fontsize=8)
    axR.set_title("Category shift (caveat): INFRA 2 -> 28", fontsize=10)
    plt.tight_layout(); plt.savefig("figures/fig4_small_vs_large.png", dpi=200, bbox_inches="tight")
    plt.close(); print("wrote figures/fig4_small_vs_large.png")

# ============ FIG 5: MTTR distribution per pipeline (box-plot) ============
def fig_mttr():
    order=[("rulebased","5","rulebased"),("pure_llm","5","pure_llm"),
           ("microrca","5","microrca"),("dechaosbox",None,"dechaosbox")]
    data=[]; labels=[]
    for p,k,lab in order:
        if k is None:
            sub=[r for r in rows if r["pipeline"]==p]
        else:
            sub=[r for r in rows if r["pipeline"]==p and r.get("rca_samples","")==k]
        # real recoveries only (< 170s); timeouts excluded so the box shows the actual recovery shape
        vals=[num(r,"mttr_5pct") for r in sub if num(r,"mttr_5pct") is not None and num(r,"mttr_5pct")<170]
        if vals:
            data.append(vals); labels.append(f"{lab}\n(n={len(vals)})")
    fig, ax = plt.subplots(figsize=(7,4))
    try:
        bp=ax.boxplot(data, tick_labels=labels, showfliers=True, patch_artist=True,
                      medianprops=dict(color="black"))
    except TypeError:  # older matplotlib
        bp=ax.boxplot(data, labels=labels, showfliers=True, patch_artist=True,
                      medianprops=dict(color="black"))
    for patch in bp["boxes"]: patch.set_facecolor(C_ALT)
    ax.set_ylabel("MTTR to 5% (s), real recoveries")
    ax.set_title("Recovery time is mechanism-bound, not RCA-driven\n(bimodal: fast pod restart vs ~100s readiness)", fontsize=10)
    plt.setp(ax.get_xticklabels(), fontsize=8)
    plt.tight_layout(); plt.savefig("figures/fig5_mttr.png", dpi=200, bbox_inches="tight")
    plt.close(); print("wrote figures/fig5_mttr.png")

# ============ FIG 6: fault x category heatmap (dechaosbox) ============
def fig_fault_category():
    faults=["pod-kill","net-latency","net-loss","stress-cpu","stress-mem","http-abort"]
    cats=["DEPENDENCY","INFRA","CODE_BUG","RESOURCE","TRAFFIC","CONFIG","UNKNOWN"]
    sub=[r for r in rows if r["pipeline"]=="dechaosbox" and r.get("rcaCategory") and r.get("fault")]
    if not sub:
        print("skip fig6: no dechaosbox rows with fault+category"); return
    import numpy as np
    M=np.zeros((len(faults),len(cats)))
    for r in sub:
        f=r.get("fault"); c=r.get("rcaCategory")
        if f in faults and c in cats:
            M[faults.index(f)][cats.index(c)]+=1
    # row-normalize to show, per fault, where its categories land
    rowsum=M.sum(axis=1, keepdims=True); rowsum[rowsum==0]=1
    Mn=M/rowsum
    fig, ax = plt.subplots(figsize=(7.5,4.2))
    im=ax.imshow(Mn, cmap="Blues", aspect="auto", vmin=0, vmax=1)
    ax.set_xticks(range(len(cats))); ax.set_xticklabels(cats, rotation=35, ha="right", fontsize=8)
    ax.set_yticks(range(len(faults))); ax.set_yticklabels(faults, fontsize=8)
    # annotate raw counts
    for i in range(len(faults)):
        for j in range(len(cats)):
            if M[i][j]>0:
                ax.text(j,i,int(M[i][j]),ha="center",va="center",
                        fontsize=7, color="white" if Mn[i][j]>0.5 else "black")
    ax.set_title("dechaosbox category assignment by fault type (row-normalized)\ncategories not cleanly fault-separable; DEPENDENCY dominant but not universal", fontsize=10)
    fig.colorbar(im, ax=ax, fraction=0.046, pad=0.04, label="share of fault's runs")
    plt.tight_layout(); plt.savefig("figures/fig6_fault_category.png", dpi=200, bbox_inches="tight")
    plt.close(); print("wrote figures/fig6_fault_category.png")

if __name__ == "__main__":
    fig_grounding()
    fig_kablation()
    fig_theta()
    fig_small_vs_large()
    fig_mttr()
    fig_fault_category()
    print("\nDone. PNGs in ./figures/")
