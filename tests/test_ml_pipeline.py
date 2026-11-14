"""Mekânsal CV, fizik-yolu örnekleyicisi, metrikler ve kayıp fonksiyonu."""
import numpy as np
import pandas as pd
import pytest
import torch

from src.data_engineering.feature_matrix import build_feature_matrix, MODEL_FEATURES
from src.evaluation.spatial_cv import assign_spatial_blocks, spatial_folds, inner_validation_split
from src.evaluation.metrics import set_pga, pga_monotonicity, critical_pga_from_curve
from src.pinn.loss import PhysicsInformedLoss
from src.pinn.physics_paths import PhysicsPathSampler


def _toy_table(n=3000, seed=0):
    rng = np.random.RandomState(seed)
    df, _ = build_feature_matrix(
        elevation_m=rng.uniform(200, 2000, n), slope_deg=rng.uniform(0, 50, n),
        aspect_deg=rng.uniform(0, 360, n), litho_array=rng.choice([7, 10, 11, 15, 27], n),
        pga_array=rng.uniform(0.05, 1.0, n))
    df["lon"] = rng.uniform(35.7, 39.2, n); df["lat"] = rng.uniform(35.9, 38.6, n)
    df["label"] = (rng.rand(n) < 0.3).astype(int)
    df["polygon_id"] = np.where(df.label == 1, rng.randint(0, 200, n), 10_000 + np.arange(n))
    return df


def test_spatial_folds_have_disjoint_blocks_and_whole_polygons():
    df = _toy_table()
    blocks = assign_spatial_blocks(df, 0.25)
    y = df.label.to_numpy()
    for tr, te in spatial_folds(y, blocks, 5):
        assert not set(blocks[tr]) & set(blocks[te])
        pid = df.polygon_id.to_numpy()
        pos = df.label.to_numpy() == 1
        assert not set(pid[tr][pos[tr]]) & set(pid[te][pos[te]])
        tr2, va = inner_validation_split(tr, y, blocks)
        assert not set(blocks[tr2]) & set(blocks[va])


def test_set_pga_recomputes_dn_consistently():
    df = _toy_table(200)
    X = df[MODEL_FEATURES].to_numpy(np.float64)
    X2 = set_pga(X, MODEL_FEATURES, 0.8)
    ref, _ = build_feature_matrix(
        elevation_m=df.elevation_m.values, slope_deg=df.slope_deg.values,
        aspect_deg=np.rad2deg(np.arctan2(df.aspect_sin, df.aspect_cos)).values % 360,
        litho_array=df.litho_id.values, pga_array=np.full(len(df), 0.8))
    i = MODEL_FEATURES.index("log_dn_cm")
    assert np.allclose(X2[:, i], ref["log_dn_cm"].values)


def test_physics_path_pairs_follow_physics():
    df = _toy_table(500)
    X = df[MODEL_FEATURES].to_numpy(np.float64)
    mean, std = X.mean(0), np.where(X.std(0) < 1e-8, 1, X.std(0))
    s = PhysicsPathSampler(X, MODEL_FEATURES, mean, std)
    Xa, Xb = s.sample(600)
    A, B = Xa * std + mean, Xb * std + mean
    ip, isl, iky, idn = (MODEL_FEATURES.index(c) for c in ("pga_g", "slope_deg", "ky_g", "log_dn_cm"))
    assert np.all(B[:200, ip] > A[:200, ip])                       # PGA yolu
    assert np.all(B[200:400, isl] >= A[200:400, isl])              # eğim yolu
    assert np.all(B[200:, iky] <= A[200:, iky] + 1e-6)             # θ↑ ya da m↑ ⇒ Ky↓
    assert np.allclose(B[400:, isl], A[400:, isl])                 # doygunluk yolunda eğim sabit
    assert np.all(B[:, idn] >= A[:, idn] - 1e-6)                   # her yolda Dn↑


def test_pore_pressure_lowers_ky():
    from src.geomechanics.hydrology import pore_pressure
    from src.geomechanics.mohr_coulomb import StaticFS, CriticalAcceleration
    th = 30.0
    ky = [float(CriticalAcceleration(StaticFS(10, 32, 19, 5, th, pore_pressure(m, 5, th)), th))
          for m in (0.0, 0.5, 1.0)]
    assert ky[0] > ky[1] > ky[2] >= 0.0
    assert pore_pressure(1.0, 5, 0.0) == pytest.approx(9.81 * 5)


def test_path_penalty_zero_when_monotone_and_positive_when_not():
    loss = PhysicsInformedLoss(lambda_mono=1.0)
    a = torch.tensor([0.1, 0.2]); b = torch.tensor([0.3, 0.4])
    assert loss.path_penalty(a, b).item() == 0.0
    assert loss.path_penalty(b, a).item() == pytest.approx(0.2)


def test_lambda_annealing_is_linear_from_initial_value():
    loss = PhysicsInformedLoss(lambda_phys=1.0)
    for ep in range(1, 11):
        loss.anneal_lambda(ep, 10, max_lambda=5.0)
        assert loss.lambda_phys == pytest.approx(1.0 + 4.0 * ep / 10)


def test_monotonicity_metric_and_crossing():
    P = np.array([[0.1, 0.5], [0.2, 0.4], [0.3, 0.6]])
    m = pga_monotonicity(P, tol=0.01)
    assert m["mono_violation_rate"] == 0.5
    grid = np.array([0.1, 0.2, 0.3])
    assert critical_pga_from_curve(grid, np.array([0.2, 0.4, 0.6]), 0.5) == pytest.approx(0.25)
    assert critical_pga_from_curve(grid, np.array([0.1, 0.2, 0.3]), 0.5) is None


def test_delong_matches_sklearn_auc_and_detects_difference():
    from sklearn.metrics import roc_auc_score
    from src.evaluation.metrics import delong_test
    rng = np.random.default_rng(0)
    y = rng.integers(0, 2, 2000)
    good = y + rng.normal(0, 0.8, 2000)
    bad = y + rng.normal(0, 3.0, 2000)
    r = delong_test(y, good, bad)
    assert r["auc1"] == pytest.approx(roc_auc_score(y, good))
    assert r["auc2"] == pytest.approx(roc_auc_score(y, bad))
    assert r["p_value"] < 1e-6
    assert delong_test(y, good, good)["delta"] == 0.0


def test_block_bootstrap_keeps_blocks_whole_and_calibration_ece():
    from src.evaluation.metrics import block_bootstrap_weights, calibration_summary, holm_adjust
    blocks = np.repeat(np.arange(10), 5)
    for w in block_bootstrap_weights(blocks, n_boot=20):
        assert w.sum() == len(blocks)
        assert all(len(set(w[blocks == b])) == 1 for b in range(10))   # blok bütün çekilir
    p = np.linspace(0, 1, 10001)
    y = (np.random.default_rng(1).random(p.size) < p).astype(int)   # kalibre
    assert calibration_summary(y, p)["ece"] < 0.03
    assert calibration_summary(y, np.clip(p + 0.3, 0, 1))["ece"] > 0.2
    assert holm_adjust([0.01, 0.04, 0.03]) == pytest.approx([0.03, 0.06, 0.06])
