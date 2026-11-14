"""
Script 18: İstatistiksel değerlendirme — güven aralıkları, anlamlılık, kalibrasyon
=================================================================================

scripts/09'un katlar-dışı (OOF) tahminleri (outputs/results/oof_all.parquet) ve
kat bazlı metrikleri (benchmark_folds.csv) üzerinden:

  1. Mekânsal blok bootstrap %95 güven aralığı: ROC-AUC, PR-AUC, Brier, dik-arazi AUC
     (0.25° bloklar iadeli çekilir; kümelenmiş heyelanların bağımlılığı korunur)
  2. Nihai model (pinn_v2_L) ile her modelin eşli karşılaştırması:
       - blok bootstrap ΔAUC %95 GA ve iki yönlü p (Holm düzeltmeli)  ← birincil
       - DeLong testi (örnek bağımsızlığı varsayar; mekânsal veride iyimser)
       - kat-eşli t-testi ve Wilcoxon (n = 5 kat; Wilcoxon'un en küçük p'si 0.0625)
  3. Kalibrasyon: güvenilirlik eğrisi, ECE / MCE

Çıktılar:
  outputs/results/statistical_evaluation.json
  outputs/figures/calibration_reliability.png
  outputs/figures/auc_bootstrap_ci.png

Kullanım:
  python3 scripts/18_statistical_evaluation.py [--boot 1000] [--ref pinn_v2_L]
"""
import argparse
import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from config import OUTPUTS_DIR, FIGURES_DIR
from src.evaluation.metrics import (
    delong_test, block_bootstrap_weights, calibration_summary, holm_adjust,
)

RESULTS_DIR = OUTPUTS_DIR / "results"
STEEP_DEG = 15.0
CAL_MODELS = ["newmark", "logreg_L", "rf_L", "gbm_L", "mlp_L", "pinn_v2_L"]


def _metrics(y, p, w, steep):
    from sklearn.metrics import roc_auc_score, average_precision_score
    out = {"roc_auc": roc_auc_score(y, p, sample_weight=w),
           "pr_auc": average_precision_score(y, p, sample_weight=w),
           "brier": float(np.average((np.clip(p, 0, 1) - y) ** 2, weights=w))}
    ws = w[steep]
    if ws.sum() > 0 and 0 < np.average(y[steep], weights=ws) < 1:
        out["roc_auc_steep"] = roc_auc_score(y[steep], p[steep], sample_weight=ws)
    return out


def _ci(vals):
    v = np.asarray(vals, float)
    v = v[np.isfinite(v)]
    return [round(float(np.percentile(v, 2.5)), 4), round(float(np.percentile(v, 97.5)), 4)]


def main(n_boot: int, ref: str):
    from scipy.stats import ttest_rel, wilcoxon

    tab = pd.read_parquet(RESULTS_DIR / "oof_all.parquet")
    labels = json.loads((RESULTS_DIR / "benchmark_summary.json").read_text())["models"]
    y = tab["label"].to_numpy(int)
    blocks = tab["block"].to_numpy()
    steep = tab["slope_deg"].to_numpy(float) >= STEEP_DEG
    models = [c[2:] for c in tab.columns if c.startswith("p_") and tab[c].notna().all()]
    if ref not in models:
        raise SystemExit(f"Referans model OOF'ta yok: {ref} (önce scripts/09 çalıştırın)")
    P = {m: tab[f"p_{m}"].to_numpy(float) for m in models}
    print(f"{len(models)} model, {len(y):,} örnek, {len(np.unique(blocks))} blok, B = {n_boot}")

    ones = np.ones(len(y))
    point = {m: _metrics(y, P[m], ones, steep) for m in models}
    boot = {m: {k: [] for k in point[m]} for m in models}
    dauc = {m: [] for m in models if m != ref}
    for w in block_bootstrap_weights(blocks, n_boot, seed=0):
        cur = {m: _metrics(y, P[m], w, steep) for m in models}
        for m in models:
            for k, v in cur[m].items():
                boot[m][k].append(v)
        for m in dauc:
            dauc[m].append(cur[ref]["roc_auc"] - cur[m]["roc_auc"])

    per_model = {}
    for m in models:
        per_model[m] = {"label": labels.get(m, {}).get("label", m)}
        for k, v in point[m].items():
            per_model[m][k] = {"value": round(float(v), 4), "ci95": _ci(boot[m][k])}
        cal = calibration_summary(y, P[m])
        per_model[m]["ece"] = round(cal["ece"], 4)
        per_model[m]["mce"] = round(cal["mce"], 4)
        if m in CAL_MODELS:
            per_model[m]["reliability"] = cal["bins"]

    # --- Eşli karşılaştırmalar (ref vs diğerleri) ---
    folds = pd.read_csv(RESULTS_DIR / "benchmark_folds.csv")
    fa = folds[folds.model == ref].set_index("fold")["roc_auc"]
    comps = []
    for m in dauc:
        d = np.asarray(dauc[m])
        p_boot = min(1.0, 2 * min((d <= 0).mean(), (d >= 0).mean()) + 1.0 / len(d))
        dl = delong_test(y, P[ref], P[m])
        fb = folds[folds.model == m].set_index("fold")["roc_auc"].reindex(fa.index)
        fd = (fa - fb).to_numpy()
        comps.append({
            "model": m, "label": per_model[m]["label"],
            "delta_auc": round(float(point[ref]["roc_auc"] - point[m]["roc_auc"]), 4),
            "delta_auc_ci95_block_bootstrap": _ci(d),
            "p_block_bootstrap": float(p_boot),
            "p_delong": dl["p_value"], "delong_z": round(dl["z"], 2),
            "fold_mean_delta_auc": round(float(fd.mean()), 4),
            "p_fold_paired_t": float(ttest_rel(fa, fb).pvalue) if np.ptp(fd) > 0 else None,
            "p_fold_wilcoxon": float(wilcoxon(fd).pvalue) if np.any(fd != 0) else None,
        })
    for key in ("p_block_bootstrap", "p_delong"):
        for c, a in zip(comps, holm_adjust([c[key] for c in comps])):
            c[key + "_holm"] = a

    out = {
        "protocol": {
            "source": "scripts/09 mekânsal blok CV katlar-dışı tahminleri (OOF), 0.25° bloklar",
            "n_samples": int(len(y)), "n_blocks": int(len(np.unique(blocks))),
            "n_bootstrap": n_boot, "steep_deg": STEEP_DEG, "reference_model": ref,
            "primary_test": "blok bootstrap ΔAUC (mekânsal bağımlılığı korur); Holm düzeltmeli",
            "notes": [
                f"Bootstrap p'nin çözünürlüğü 1/B = {1 / n_boot:g}; Holm düzeltmesinden sonra en küçük "
                f"değer {(len(models) - 1) / n_boot:g} olur (gözlenen tüm çekilişlerde Δ > 0).",
                "DeLong p-değerleri örnek bağımsızlığı varsayar; kümelenmiş heyelan verisinde iyimserdir.",
                "Kat-eşli testlerde n = 5; Wilcoxon'un ulaşabileceği en küçük iki yönlü p 0.0625'tir.",
                "Havuzlanmış OOF AUC, kat ortalaması AUC'dan biraz farklı olabilir (katlar arası ölçek farkı).",
                "ECE: 10 eşit genişlikli kutu; olasılıklar %28.6 pozitif oranlı örneklem tasarımına göredir.",
            ],
        },
        "models": per_model,
        "comparisons_vs_reference": comps,
    }
    path = RESULTS_DIR / "statistical_evaluation.json"
    path.write_text(json.dumps(out, indent=2, ensure_ascii=False))

    print(f"\n{'model':22s} {'AUC [95% GA]':>24s} {'ECE':>6s}")
    for m in models:
        a = per_model[m]["roc_auc"]
        print(f"{m:22s} {a['value']:.3f} [{a['ci95'][0]:.3f}, {a['ci95'][1]:.3f}]   {per_model[m]['ece']:.3f}")
    print(f"\n{ref} ile karşılaştırma (ΔAUC, blok-bootstrap GA, p_holm):")
    for c in comps:
        print(f"  {c['model']:22s} Δ={c['delta_auc']:+.3f} {c['delta_auc_ci95_block_bootstrap']} "
              f"p_boot={c['p_block_bootstrap_holm']:.3g} p_DeLong={c['p_delong_holm']:.3g}")
    _plot(per_model, models, ref)
    print(f"\nKaydedildi: {path}")


def _plot(per_model, models, ref):
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt

    fig, ax = plt.subplots(figsize=(6, 6))
    ax.plot([0, 1], [0, 1], "k--", lw=1, label="mükemmel kalibrasyon")
    for m in CAL_MODELS:
        if m not in per_model:
            continue
        b = per_model[m]["reliability"]
        ax.plot([r["p_mean"] for r in b], [r["obs_rate"] for r in b], "o-",
                lw=2.2 if m == ref else 1.2, label=f"{per_model[m]['label']} (ECE {per_model[m]['ece']:.3f})")
    ax.set_xlabel("Tahmin edilen olasılık")
    ax.set_ylabel("Gözlenen heyelan oranı")
    ax.set_title("Güvenilirlik eğrisi — mekânsal CV katlar-dışı")
    ax.legend(fontsize=8, loc="upper left")
    fig.tight_layout()
    fig.savefig(FIGURES_DIR / "calibration_reliability.png", dpi=150)
    plt.close(fig)

    order = sorted(models, key=lambda m: per_model[m]["roc_auc"]["value"])
    fig, ax = plt.subplots(figsize=(7, 0.38 * len(order) + 1.2))
    for i, m in enumerate(order):
        a = per_model[m]["roc_auc"]
        ax.errorbar(a["value"], i, xerr=[[a["value"] - a["ci95"][0]], [a["ci95"][1] - a["value"]]],
                    fmt="o", color="C3" if m == ref else "C0", capsize=3)
    ax.set_yticks(range(len(order)), [per_model[m]["label"] for m in order], fontsize=8)
    ax.set_xlabel("ROC-AUC (havuzlanmış OOF) ve %95 blok-bootstrap GA")
    ax.grid(axis="x", alpha=0.3)
    fig.tight_layout()
    fig.savefig(FIGURES_DIR / "auc_bootstrap_ci.png", dpi=150)
    plt.close(fig)


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description="İstatistiksel değerlendirme (GA, anlamlılık, kalibrasyon)")
    ap.add_argument("--boot", type=int, default=1000)
    ap.add_argument("--ref", default="pinn_v2_L")
    a = ap.parse_args()
    main(a.boot, a.ref)
