#!/usr/bin/env python3
"""
make_figures_paper.py -- paper-ready versions of the dechaosbox figures.

Same data and same calculations as make_figures.py; only the presentation changes:
  * exact column widths (IEEE: single 3.5 in, double 7.16 in), no bbox "tight" cropping
    so the saved width is exactly the column width
  * fonts 7-9 pt at final printed size (readable after placement, no scaling needed)
  * vector PDF (fonts embedded as TrueType/Type 42 -> passes IEEE PDF eXpress)
    + 600 dpi PNG for systems that want raster
  * in-figure titles removed by default (the caption goes in LaTeX);
    suggested captions are written to figures_paper/captions.txt
  * fig1: no orange/legend mismatch -- pure_llm's 0% is marked in orange directly
  * fig3: legend moved below the plot so it no longer hides the data

Run from experiments/harness/ :
    python make_figures_paper.py              # IEEE layout (default)
    python make_figures_paper.py --double     # every figure at full double-column width
    python make_figures_paper.py --titles     # keep short titles inside the figures

Output: ./figures_paper/  (your original ./figures/ is not touched)
"""
import csv, os, sys
from collections import Counter

try:
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    from matplotlib.patches import Patch
except ImportError:
    print("ERROR: matplotlib not installed. Run:  pip install matplotlib")
    sys.exit(1)

# ---------------- settings ----------------
SINGLE = 3.5     # in, IEEE single column
DOUBLE = 7.16    # in, IEEE double column
PNG_DPI = 600
ALL_DOUBLE = "--double" in sys.argv
TITLES = "--titles" in sys.argv
OUT = "figures_paper"

RESULTS = "results.csv"
RESULTS_LARGE = "results_large.csv"
if not os.path.exists(RESULTS):
    print(f"ERROR: {RESULTS} not found. Run from experiments/harness/.")
    sys.exit(1)
os.makedirs(OUT, exist_ok=True)
rows = list(csv.DictReader(open(RESULTS)))

plt.rcParams.update({
    "font.size": 8, "axes.labelsize": 8, "axes.titlesize": 8,
    "xtick.labelsize": 7.5, "ytick.labelsize": 7.5, "legend.fontsize": 7,
    "axes.linewidth": 0.6, "xtick.major.width": 0.6, "ytick.major.width": 0.6,
    "lines.linewidth": 1.2, "lines.markersize": 4,
    "pdf.fonttype": 42, "ps.fonttype": 42,          # embed TrueType, no Type 3 fonts
    "savefig.dpi": PNG_DPI,
})

def num(r, k):
    try: return float(r.get(k, ""))
    except (ValueError, TypeError): return None

def width(default):
    return DOUBLE if ALL_DOUBLE else default

def title(ax, text):
    if TITLES: ax.set_title(text)

C_MAIN, C_ALT, C_MUTE, C_WARN = "#2E5496", "#8FAADC", "#BFBFBF", "#C55A11"
CAPTIONS = {}

def save(fig, name, caption):
    for ext in ("pdf", "png"):
        fig.savefig(os.path.join(OUT, f"{name}.{ext}"))   # no bbox_inches -> exact width
    w, h = fig.get_size_inches()
    plt.close(fig)
    CAPTIONS[name] = caption
    print(f"wrote {OUT}/{name}.pdf + .png   {w:.2f} x {h:.2f} in   "
          f"PNG {round(w*PNG_DPI)} x {round(h*PNG_DPI)} px @ {PNG_DPI} dpi")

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
        labels.append(lab); vals.append(gt/len(ok)*100 if ok else 0)
        colors.append(C_WARN if p=="pure_llm" else C_MUTE if p in ("rulebased","microrca") else C_MAIN)
    fig, ax = plt.subplots(figsize=(width(SINGLE), 2.3), layout="constrained")
    bars=ax.bar(labels, vals, color=colors, width=0.7)
    for b,v,c in zip(bars,vals,colors):
        ax.text(b.get_x()+b.get_width()/2, v+(5 if v<1 else 2), f"{v:.0f}%", ha="center", fontsize=7,
                color=C_WARN if c==C_WARN else "black", fontweight="bold" if c==C_WARN else "normal")
    i0 = labels.index("pure_llm")                       # make the 0% bar visible as a marker
    ax.plot([i0-0.35, i0+0.35], [0.6, 0.6], color=C_WARN, lw=2.5, solid_capstyle="butt")
    ax.set_ylabel("Grounded diagnoses (%)"); ax.set_ylim(0,112)
    ax.axhline(100, color="#DDDDDD", lw=0.6, zorder=0)
    plt.setp(ax.get_xticklabels(), rotation=30, ha="right", rotation_mode="anchor")
    ax.legend(handles=[Patch(color=C_MUTE, label="non-LLM baseline"),
                       Patch(color=C_WARN, label="LLM, no verification"),
                       Patch(color=C_MAIN, label="dechaosbox")],
              loc="lower center", bbox_to_anchor=(0.5, 1.0), ncol=3, frameon=False,
              handlelength=1, columnspacing=1)
    title(ax, "Grounding rate by pipeline")
    save(fig, "fig1_grounding",
         "Grounding rate by pipeline. With the same LLM, the unverified pure-LLM pipeline produces 0% "
         "grounded diagnoses, while dechaosbox reaches 95-99% across k. Non-LLM baselines (grey) are "
         "trivially grounded since they make no LLM claim to verify.")

# ============ FIG 2: k-ablation ============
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
    fig, ax1 = plt.subplots(figsize=(width(SINGLE), 2.4), layout="constrained")
    ax1.plot(x, agree, "o-", color=C_MAIN, label="mean agreement (A)")
    ax1.plot(x, R, "s-", color=C_WARN, label="mean risk (R)")
    ax1.set_xlabel("k (self-consistency samples)"); ax1.set_ylabel("agreement / risk")
    ax1.set_xticks(x); ax1.set_ylim(0,1.05)
    ax2=ax1.twinx()
    ax2.plot(x, esc, "^--", color="#548235", label="escalation (%)")
    ax2.set_ylabel("escalation (%)"); ax2.set_ylim(0,100)
    l1,lab1=ax1.get_legend_handles_labels(); l2,lab2=ax2.get_legend_handles_labels()
    ax1.legend(l1+l2, lab1+lab2, loc="lower center", bbox_to_anchor=(0.5, 1.0), ncol=3,
               frameon=False, handlelength=1.8, columnspacing=0.8)
    title(ax1, "k-ablation")
    save(fig, "fig2_kablation",
         "Effect of the number of self-consistency samples k: higher k lowers mean agreement, "
         "raises mean risk and increases the escalation rate.")

# ============ FIG 3: theta sweep ============
def fig_theta():
    HARD_BLOCK={"ROLLBACK_DEPLOY","DELETE_USER_DATA","RBAC_CHANGE"}
    sub=[r for r in rows if r["pipeline"]=="dechaosbox" and r.get("rca_samples")=="5" and num(r,"R") is not None]
    if len(sub)<20:
        sub=[r for r in rows if r["pipeline"]=="dechaosbox" and num(r,"R") is not None]
    thetas=[0.0,0.1,0.2,0.3,0.4,0.5,0.6,0.7,0.8,0.9,1.0]
    NON_ACT={"HUMAN_ESCALATION","NO_ACTION"}
    risk=[]; na=[]; hb=[]; gr=[]; auto=[]; n=len(sub)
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
    fig, ax = plt.subplots(figsize=(width(SINGLE), 2.9), layout="constrained")
    ax.stackplot(thetas, risk, na, hb, gr,
                 labels=["risk layer (tunable)","LLM non-actionable",
                         "hard-block floor","grounding floor"],
                 colors=["#3B6EA5", "#8C8C8C", "#D1701C", "#C9C9C9"])
    ax.plot(thetas, auto, "k--", lw=1.3, label="auto-executed")
    ax.set_xlabel(r"risk threshold $\theta$"); ax.set_ylabel("share of runs (%)")
    ax.set_ylim(0,100); ax.set_xlim(0,1)
    ax.legend(loc="upper center", bbox_to_anchor=(0.5, -0.24), ncol=2, frameon=False,
              handlelength=1.5, columnspacing=1)
    title(ax, r"Escalation decomposition vs $\theta$ (k=5)")
    save(fig, "fig3_theta_sweep",
         "Escalation decomposition versus the risk threshold theta (k=5). Escalation is dominated by "
         "the LLM declining to act (HUMAN_ESCALATION / NO_ACTION), not by the safety layers.")

# ============ FIG 4: small vs large ============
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
    fig, (axL, axR) = plt.subplots(1,2, figsize=(DOUBLE, 2.5), layout="constrained",
                                   gridspec_kw={"width_ratios":[1,2]})
    m=["Grounding","UNKNOWN"]; sv=[gpct(small),upct(small)]; lv=[gpct(large),upct(large)]
    x=range(len(m)); w=0.38
    axL.bar([i-w/2 for i in x], sv, w, label="mistral-small", color=C_MAIN)
    axL.bar([i+w/2 for i in x], lv, w, label="mistral-large", color=C_WARN)
    for i,v in enumerate(sv): axL.text(i-w/2, v+2, f"{v:.0f}", ha="center", fontsize=7)
    for i,v in enumerate(lv): axL.text(i+w/2, v+2, f"{v:.0f}", ha="center", fontsize=7)
    axL.set_xticks(list(x)); axL.set_xticklabels(m); axL.set_ylim(0,115)
    axL.set_ylabel("share of runs (%)")
    axL.set_title("(a) reliability", fontsize=8)
    xs=range(len(cats))
    axR.bar([i-w/2 for i in xs], [cs.get(c,0) for c in cats], w, label="mistral-small", color=C_MAIN)
    axR.bar([i+w/2 for i in xs], [cl.get(c,0) for c in cats], w, label="mistral-large", color=C_WARN)
    axR.set_xticks(list(xs)); axR.set_xticklabels(cats, rotation=30, ha="right", rotation_mode="anchor")
    axR.set_ylabel("count")
    axR.set_title("(b) RCA category distribution", fontsize=8)
    axR.legend(frameon=False)
    save(fig, "fig4_small_vs_large",
         "Small vs. large model. (a) Grounding and UNKNOWN rates are nearly identical. "
         "(b) The category distribution shifts (INFRA 2 -> 28), a caveat on category-level conclusions.")

# ============ FIG 5: MTTR ============
def fig_mttr():
    order=[("rulebased","5","rulebased"),("pure_llm","5","pure_llm"),
           ("microrca","5","microrca"),("dechaosbox",None,"dechaosbox")]
    data=[]; labels=[]
    for p,k,lab in order:
        sub=[r for r in rows if r["pipeline"]==p] if k is None else \
            [r for r in rows if r["pipeline"]==p and r.get("rca_samples","")==k]
        vals=[num(r,"mttr_5pct") for r in sub if num(r,"mttr_5pct") is not None and num(r,"mttr_5pct")<170]
        if vals:
            data.append(vals); labels.append(f"{lab}\n(n={len(vals)})")
    fig, ax = plt.subplots(figsize=(width(SINGLE), 2.4), layout="constrained")
    kw=dict(showfliers=True, patch_artist=True, widths=0.55,
            medianprops=dict(color="black", lw=1), flierprops=dict(markersize=3, markeredgewidth=0.6),
            boxprops=dict(lw=0.7), whiskerprops=dict(lw=0.7), capprops=dict(lw=0.7))
    try:    bp=ax.boxplot(data, tick_labels=labels, **kw)
    except TypeError: bp=ax.boxplot(data, labels=labels, **kw)
    for patch in bp["boxes"]: patch.set_facecolor(C_ALT)
    ax.set_ylabel("MTTR to 5% (s)")
    plt.setp(ax.get_xticklabels(), fontsize=7)
    title(ax, "Recovery time (real recoveries)")
    save(fig, "fig5_mttr",
         "MTTR (time to recover to within 5% of baseline) for real recoveries (< 170 s). Recovery time is "
         "mechanism-bound rather than RCA-driven: bimodal between fast pod restart and ~100 s readiness.")

# ============ FIG 6: fault x category heatmap ============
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
        if f in faults and c in cats: M[faults.index(f)][cats.index(c)]+=1
    rowsum=M.sum(axis=1, keepdims=True); rowsum[rowsum==0]=1
    Mn=M/rowsum
    fig, ax = plt.subplots(figsize=(width(SINGLE), 2.7), layout="constrained")
    im=ax.imshow(Mn, cmap="Blues", aspect="auto", vmin=0, vmax=1)
    ax.set_xticks(range(len(cats))); ax.set_xticklabels(cats, rotation=40, ha="right", rotation_mode="anchor", fontsize=7)
    ax.set_yticks(range(len(faults))); ax.set_yticklabels(faults, fontsize=7)
    ax.tick_params(length=2)
    for i in range(len(faults)):
        for j in range(len(cats)):
            if M[i][j]>0:
                ax.text(j,i,int(M[i][j]),ha="center",va="center",
                        fontsize=7, color="white" if Mn[i][j]>0.5 else "black")
    cb=fig.colorbar(im, ax=ax, fraction=0.05, pad=0.02)
    cb.set_label("share of fault's runs", fontsize=7); cb.ax.tick_params(labelsize=7, length=2)
    title(ax, "Category assignment by fault type")
    save(fig, "fig6_fault_category",
         "dechaosbox RCA category assignment by injected fault type (row-normalized; cell values are raw "
         "counts). Categories are not cleanly fault-separable; DEPENDENCY is dominant but not universal.")

if __name__ == "__main__":
    fig_grounding(); fig_kablation(); fig_theta()
    fig_small_vs_large(); fig_mttr(); fig_fault_category()
    with open(os.path.join(OUT, "captions.txt"), "w", encoding="utf-8") as f:
        for k,v in CAPTIONS.items(): f.write(f"{k}:\n{v}\n\n")
    print(f"\nDone. PDF + {PNG_DPI} dpi PNG in ./{OUT}/  (suggested captions: {OUT}/captions.txt)")
