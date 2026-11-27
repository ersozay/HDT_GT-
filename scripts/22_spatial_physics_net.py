"""
Script 22: SpatialPhysicsNet (11×11 patch CNN + MLP + PINN) ablasyonu

Soru: 11×11 mekânsal bağlam ve önerilen iki ek fizik terimi (L_Newmark, L_Topuk)
nihai PINN v2'ye (MLP, v3 öznitelikleri) bir şey katıyor mu?

Aynı mekânsal blok ayrımı (03_train_pinn.py ile birebir: 0.25° blok, kat 0,
seed 42) üzerinde üç model:
  pinn_v2_L    : MLP, tablo öznitelikleri (referans)
  spatial      : SpatialPhysicsNet, aynı kayıp (Focal + stabilite + fizik-yolu)
  spatial_phys : spatial + λ_N·L_Newmark + λ_T·L_Topuk

Ek tanı: test pozitiflerinin Ky > PGA alt kümesinde duyarlılık (recall). L_Newmark
bu kümeyi cezalandırır; envanterdeki heyelanların ~%48'i bu kümededir (c', φ'
litoloji proxy'si ve ~1 km ShakeMap nedeniyle).

Kullanım:
  python3 scripts/22_spatial_physics_net.py [--epochs 150] [--folds 1]
Çıktılar: outputs/results/spatial_net_ablation.json, outputs/figures/spatial_net_ablation.png,
          outputs/models/spatial/best_model.pt (spatial, kat 0)
"""
import sys
import json
import time
import argparse
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).parent.parent))

from config import DATA_PROCESSED, FIGURES_DIR, MODELS_DIR, OUTPUTS_DIR, ensure_dirs
from src.data_engineering.feature_matrix import load_feature_table, MODEL_FEATURES_V3
from src.data_engineering.patches import load_or_build_patches, patch_columns, DEFAULT_RASTERS
from src.evaluation.spatial_cv import assign_spatial_blocks, spatial_folds, inner_validation_split
from src.evaluation.models import make_model
from src.evaluation.metrics import (classification_metrics, best_f1_threshold,
                                    pga_response, pga_monotonicity)

MODELS = ("pinn_v2_L", "spatial", "spatial_phys")


def load_xy():
    df = load_feature_table(DATA_PROCESSED / "feature_matrix.parquet")
    P = load_or_build_patches(df, DATA_PROCESSED / "patches_11.npz", DEFAULT_RASTERS)
    tab = list(MODEL_FEATURES_V3)
    X_tab = df[tab].to_numpy(np.float32)
    X_sp = np.column_stack([X_tab, P.reshape(len(P), -1)])
    return df, X_tab, X_sp, tab, tab + patch_columns()


def run(epochs=150, n_folds=1, seed=42):
    ensure_dirs()
    df, X_tab, X_sp, tab_cols, sp_cols = load_xy()
    y = df["label"].to_numpy(int)
    slope = df["slope_deg"].to_numpy(float)
    ky_gt_pga = (df["ky_g"] > df["pga_g"]).to_numpy()
    blocks = assign_spatial_blocks(df, 0.25)
    folds = spatial_folds(y, blocks, n_splits=5, seed=seed)[:n_folds]

    rows = []
    for k, (tr_all, te) in enumerate(folds):
        tr, va = inner_validation_split(tr_all, y, blocks, val_frac=0.15, seed=seed)
        for name in MODELS:
            sp = name.startswith("spatial")
            X, cols = (X_sp, sp_cols) if sp else (X_tab, tab_cols)
            ck = MODELS_DIR / "spatial" if (name == "spatial" and k == 0) else None
            m = make_model("pinn_v2" if not sp else name, cols, epochs=epochs, seed=seed,
                           device="auto" if sp else "cpu", verbose=True,
                           checkpoint_dir=str(ck) if ck else None)
            t0 = time.time()
            m.fit(X[tr], y[tr], X[va], y[va])
            thr = best_f1_threshold(y[va], m.predict(X[va]))
            p = m.predict(X[te])
            met = classification_metrics(y[te], p, thr, slope=slope[te])
            s = np.random.RandomState(0).choice(te, min(2000, len(te)), replace=False)
            met.update(pga_monotonicity(pga_response(m.predict, X[s], cols)))
            pos = y[te] == 1
            hit = p >= thr
            met["recall_ky_gt_pga"] = float(hit[pos & ky_gt_pga[te]].mean())
            met["recall_ky_le_pga"] = float(hit[pos & ~ky_gt_pga[te]].mean())
            met.update(model=name, fold=k, threshold=thr, minutes=(time.time() - t0) / 60,
                       epochs_run=len(m.history.val_loss))
            print(f"[kat {k}] {name}: AUC={met['roc_auc']:.4f} dik={met.get('roc_auc_steep', np.nan):.4f} "
                  f"ihlal={met['mono_violation_rate']:.4f} recall(Ky>PGA)={met['recall_ky_gt_pga']:.3f}")
            rows.append({a: (float(b) if isinstance(b, (np.floating, float)) else b) for a, b in met.items()})

    summary = {}
    for name in MODELS:
        r = [x for x in rows if x["model"] == name]
        summary[name] = {key: float(np.mean([x[key] for x in r])) for key in
                         ("roc_auc", "roc_auc_steep", "pr_auc", "f1", "recall", "precision",
                          "mono_violation_rate", "recall_ky_gt_pga", "recall_ky_le_pga", "minutes")}
    out = {"n_folds": n_folds, "epochs_max": epochs, "split": "mekânsal blok 0.25°, 03 ile aynı",
           "positives_ky_gt_pga_frac": float(ky_gt_pga[y == 1].mean()),
           "summary": summary, "folds": rows}
    path = OUTPUTS_DIR / "results" / "spatial_net_ablation.json"
    path.write_text(json.dumps(out, indent=2, ensure_ascii=False))
    print(json.dumps(summary, indent=2))
    _plot(summary)
    print(f"Yazıldı: {path}")


def _plot(summary):
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    names = list(summary)
    keys = [("roc_auc", "ROC-AUC"), ("roc_auc_steep", "ROC-AUC (dik)"), ("pr_auc", "PR-AUC"),
            ("recall_ky_gt_pga", "Duyarlılık\n(Ky>PGA heyelanlar)")]
    fig, ax = plt.subplots(figsize=(9, 4))
    w = 0.26
    for i, n in enumerate(names):
        v = [summary[n][k] for k, _ in keys]
        b = ax.bar(np.arange(len(keys)) + (i - 1) * w, v, w, label=n,
                   color=("#8c8c8c", "#2a6fdb", "#d1495b")[i])
        ax.bar_label(b, fmt="%.3f", fontsize=7)
    ax.set_xticks(np.arange(len(keys)), [l for _, l in keys])
    ax.set_ylim(0, 1.05); ax.legend(frameon=False, fontsize=8, loc="lower left")
    ax.spines[["top", "right"]].set_visible(False)
    ax.set_title("SpatialPhysicsNet ablasyonu (mekânsal blok test katı)")
    fig.tight_layout()
    fig.savefig(FIGURES_DIR / "spatial_net_ablation.png", dpi=160)


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--epochs", type=int, default=150)
    ap.add_argument("--folds", type=int, default=1)
    ap.add_argument("--seed", type=int, default=42)
    a = ap.parse_args()
    run(a.epochs, a.folds, a.seed)
