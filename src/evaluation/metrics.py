"""
Değerlendirme metrikleri: sınıflama + fiziksel tutarlılık.

Fiziksel tutarlılık (physics consistency)
-----------------------------------------
Bir heyelan modeli, diğer her şey sabitken PGA arttığında P(heyelan)'ı
düşürmemelidir (Newmark: Dn, PGA ile monoton artar). Klasik ML modelleri bu
kısıtı garanti etmez. `pga_monotonicity` her örnek için PGA'yı bir ızgarada
tarar (Ky sabit, Dn Jibson 2007 ile yeniden hesaplanır) ve P'nin düştüğü
örneklerin oranını ölçer.
"""
from __future__ import annotations

from typing import Callable

import numpy as np
from sklearn.metrics import (
    roc_auc_score, average_precision_score, f1_score, precision_score,
    recall_score, accuracy_score, brier_score_loss, cohen_kappa_score,
)

from ..data_engineering.feature_matrix import DN_LOG_OFFSET_CM
from ..geomechanics.newmark import NewmarkDisplacement

PGA_SWEEP = np.round(np.arange(0.05, 1.201, 0.05), 3)


def best_f1_threshold(y: np.ndarray, p: np.ndarray, lo=0.05, hi=0.95, step=0.01) -> float:
    grid = np.arange(lo, hi + 1e-9, step)
    f1s = [f1_score(y, (p >= t).astype(int), zero_division=0) for t in grid]
    return float(grid[int(np.argmax(f1s))])


def classification_metrics(
    y: np.ndarray,
    p: np.ndarray,
    threshold: float,
    slope: np.ndarray | None = None,
    steep_deg: float = 15.0,
) -> dict:
    """AUC, PR-AUC, F1/precision/recall @eşik, Brier, Kappa + dik-arazi AUC."""
    y = np.asarray(y).astype(int)
    p = np.asarray(p, dtype=float)
    yhat = (p >= threshold).astype(int)
    out = {
        "roc_auc":   float(roc_auc_score(y, p)),
        "pr_auc":    float(average_precision_score(y, p)),
        "f1":        float(f1_score(y, yhat, zero_division=0)),
        "precision": float(precision_score(y, yhat, zero_division=0)),
        "recall":    float(recall_score(y, yhat, zero_division=0)),
        "accuracy":  float(accuracy_score(y, yhat)),
        "kappa":     float(cohen_kappa_score(y, yhat)),
        "brier":     float(brier_score_loss(y, np.clip(p, 0, 1))),
        "threshold": float(threshold),
    }
    # "Zor" alt küme: yalnız dik araziler. Rastgele arka plan negatiflerinin çoğu
    # düzlüktür; eğim tek başına yüksek AUC verir. Dik arazide ayırma gücü,
    # modelin eğim dışında ne öğrendiğini gösterir.
    if slope is not None:
        m = np.asarray(slope) >= steep_deg
        if m.sum() > 50 and 0 < y[m].mean() < 1:
            out["roc_auc_steep"] = float(roc_auc_score(y[m], p[m]))
            out["n_steep"] = int(m.sum())
    return out


def set_pga(X: np.ndarray, feat_cols: list[str], pga: float | np.ndarray) -> np.ndarray:
    """Ham öznitelik matrisinde PGA'yı değiştirir ve log Dn'yi tutarlı günceller."""
    Xs = X.copy()
    ip = feat_cols.index("pga_g")
    Xs[:, ip] = pga
    if "log_dn_cm" in feat_cols or "dn_cm" in feat_cols:
        ky = X[:, feat_cols.index("ky_g")].astype(float)
        dn_cm = NewmarkDisplacement(ky, np.broadcast_to(pga, ky.shape)) * 100.0
        if "log_dn_cm" in feat_cols:
            Xs[:, feat_cols.index("log_dn_cm")] = np.log10(dn_cm + DN_LOG_OFFSET_CM)
        if "dn_cm" in feat_cols:
            Xs[:, feat_cols.index("dn_cm")] = dn_cm
    return Xs


def pga_response(
    predict: Callable[[np.ndarray], np.ndarray],
    X: np.ndarray,
    feat_cols: list[str],
    grid: np.ndarray = PGA_SWEEP,
) -> np.ndarray:
    """(n_grid, n_samples) P matrisi: her PGA değeri için tahmin."""
    return np.stack([predict(set_pga(X, feat_cols, pg)) for pg in grid])


def pga_monotonicity(P: np.ndarray, tol: float = 0.01) -> dict:
    """
    PGA taramasındaki monotonluk ihlalleri.

    violation_rate : P'nin herhangi bir adımda > tol düştüğü örnek oranı
    mean_drop      : örnek başına toplam düşüş miktarının ortalaması
    """
    d = np.diff(P, axis=0)
    drops = np.clip(-d, 0, None)
    return {
        "mono_violation_rate": float((drops.max(axis=0) > tol).mean()),
        "mono_mean_drop": float(drops.sum(axis=0).mean()),
    }


def critical_pga_from_curve(grid: np.ndarray, curve: np.ndarray, level: float) -> float | None:
    """Eğrinin `level`'i ilk geçtiği PGA (doğrusal enterpolasyonla)."""
    over = np.where(curve >= level)[0]
    if len(over) == 0:
        return None
    i = int(over[0])
    if i == 0:
        return float(grid[0])
    x0, x1, y0, y1 = grid[i - 1], grid[i], curve[i - 1], curve[i]
    if y1 == y0:
        return float(x1)
    return float(x0 + (level - y0) * (x1 - x0) / (y1 - y0))


# ---------------------------------------------------------------------- #
# İstatistiksel çıkarım: DeLong, mekânsal blok bootstrap, kalibrasyon
# ---------------------------------------------------------------------- #
def _midrank(x: np.ndarray) -> np.ndarray:
    order = np.argsort(x, kind="mergesort")
    xs = x[order]
    n = len(x)
    ranks = np.empty(n, dtype=float)
    i = 0
    while i < n:
        j = i
        while j < n and xs[j] == xs[i]:
            j += 1
        ranks[i:j] = 0.5 * (i + j - 1) + 1.0
        i = j
    out = np.empty(n, dtype=float)
    out[order] = ranks
    return out


def delong_test(y: np.ndarray, p1: np.ndarray, p2: np.ndarray) -> dict:
    """
    İki korelasyonlu ROC-AUC için DeLong testi (DeLong ve ark. 1988; hızlı
    algoritma: Sun ve Xu 2014). Aynı örnekler üzerinde iki modelin AUC farkı.

    Not: Örneklerin bağımsızlığını varsayar; mekânsal otokorelasyonda p-değeri
    iyimserdir — blok bootstrap ile birlikte raporlanmalıdır.
    """
    from scipy.stats import norm
    y = np.asarray(y).astype(int)
    pos, neg = y == 1, y == 0
    m, n = int(pos.sum()), int(neg.sum())
    aucs, v10, v01 = [], [], []
    for p in (np.asarray(p1, float), np.asarray(p2, float)):
        tx, ty, tz = _midrank(p[pos]), _midrank(p[neg]), _midrank(np.concatenate([p[pos], p[neg]]))
        aucs.append((tz[:m].sum() - m * (m + 1) / 2) / (m * n))
        v10.append((tz[:m] - tx) / n)
        v01.append(1.0 - (tz[m:] - ty) / m)
    s10, s01 = np.cov(np.vstack(v10)), np.cov(np.vstack(v01))
    var = (s10[0, 0] + s10[1, 1] - 2 * s10[0, 1]) / m + (s01[0, 0] + s01[1, 1] - 2 * s01[0, 1]) / n
    diff = aucs[0] - aucs[1]
    z = diff / np.sqrt(var) if var > 0 else (0.0 if diff == 0 else np.inf * np.sign(diff))
    return {"auc1": float(aucs[0]), "auc2": float(aucs[1]), "delta": float(diff),
            "z": float(z), "p_value": float(2 * norm.sf(abs(z)))}


def block_bootstrap_weights(blocks: np.ndarray, n_boot: int = 1000, seed: int = 0):
    """
    Mekânsal blok bootstrap: blokları iadeli çekip her örneğe bloğunun çekilme
    sayısını ağırlık olarak verir (Künsch 1989; kümelenmiş verinin bağımlılığı korunur).
    """
    uniq, inv = np.unique(blocks, return_inverse=True)
    rng = np.random.default_rng(seed)
    for _ in range(n_boot):
        counts = np.bincount(rng.integers(0, len(uniq), len(uniq)), minlength=len(uniq))
        yield counts[inv].astype(float)


def calibration_summary(y: np.ndarray, p: np.ndarray, n_bins: int = 10) -> dict:
    """Güvenilirlik eğrisi (eşit genişlikli kutular) + ECE / MCE."""
    y = np.asarray(y, float)
    p = np.clip(np.asarray(p, float), 0, 1)
    idx = np.minimum((p * n_bins).astype(int), n_bins - 1)
    rows, ece, mce = [], 0.0, 0.0
    for b in range(n_bins):
        m = idx == b
        if not m.any():
            continue
        gap = abs(p[m].mean() - y[m].mean())
        ece += m.mean() * gap
        mce = max(mce, gap)
        rows.append({"bin": b, "n": int(m.sum()), "p_mean": float(p[m].mean()),
                     "obs_rate": float(y[m].mean())})
    return {"ece": float(ece), "mce": float(mce), "bins": rows}


def holm_adjust(pvals: list[float]) -> list[float]:
    """Holm–Bonferroni düzeltmesi (çoklu karşılaştırma)."""
    p = np.asarray(pvals, float)
    order = np.argsort(p)
    adj = np.empty_like(p)
    running = 0.0
    for k, i in enumerate(order):
        running = max(running, min(1.0, (len(p) - k) * p[i]))
        adj[i] = running
    return [float(x) for x in adj]
