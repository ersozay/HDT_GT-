"""SpatialPhysicsNet: patch çıkarıcı, model, L_Newmark / L_Topuk ve uçtan uca eğitim."""
import numpy as np
import pytest
import torch
from rasterio.transform import from_origin

from src.data_engineering.patches import extract_patches, patch_columns
from src.pinn.loss import PhysicsInformedLoss
from src.pinn.spatial_model import SpatialPhysicsNet


def _grids(h=30, w=40):
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    return {"dem": 100 * xx, "slope": np.full((h, w), 45.0, np.float32),
            "log_flow": yy, "pga_grad": np.zeros((h, w), np.float32),
            "transform": from_origin(36.0, 38.0, 0.01, 0.01)}


def test_extract_patches_center_alignment_and_edges():
    g = _grids()
    # (row 10, col 20) piksel merkezi
    P = extract_patches(g, [36.0 + 20.5 * 0.01], [38.0 - 10.5 * 0.01], size=11)
    assert P.shape == (1, 4, 11, 11)
    assert P[0, 0, 5, 5] == 0                        # bağıl DEM merkezde 0
    np.testing.assert_allclose(P[0, 0, 5, 6], 1.0)   # +1 sütun = +100 m → 1.0
    np.testing.assert_allclose(P[0, 1], 1.0)         # 45° / 45
    assert P[0, 2, 5, 5] == 10                       # satır indeksi
    # köşe noktası: kenar değeriyle doldurulur, hata yok
    Pc = extract_patches(g, [36.0005], [37.9995])
    assert Pc[0, 2, 0, 0] == 0 and Pc[0, 0, 0, 0] == 0
    with pytest.raises(ValueError):
        extract_patches(g, [35.0], [37.9])


def test_spatial_net_forward_and_gradients():
    n_tab = 7
    m = SpatialPhysicsNet(n_tab=n_tab)
    assert any(isinstance(x, torch.nn.SiLU) for x in m.modules())
    x = torch.randn(16, n_tab + len(patch_columns()), requires_grad=True)
    p = m(x)
    assert p.shape == (16, 1) and ((p >= 0) & (p <= 1)).all()
    p.sum().backward()
    assert x.grad[:, n_tab:].abs().sum() > 0       # CNN kolu gradyan alıyor
    assert m.cnn[0][0].weight.grad.abs().sum() > 0


def test_newmark_and_toe_penalties():
    p = torch.tensor([0.9, 0.9, 0.05, 0.9])
    ky = torch.tensor([0.30, 0.10, 0.30, 0.30])
    pga = torch.tensor([0.10, 0.30, 0.10, 0.10])
    nm = PhysicsInformedLoss.newmark_penalty(p, ky, pga)
    # yalnız 0. ve 3. eleman: (0.9−0.1)·(0.3−0.1) = 0.16 → ortalama 0.08
    assert nm.item() == pytest.approx(0.08, abs=1e-6)

    L = PhysicsInformedLoss(epsilon=0.05)
    slope = torch.tensor([3.0, 3.0, 20.0, 3.0])
    lf = torch.tensor([-2.0, 1.0, -2.0, -2.0])     # 1: vadi tabanı, 2: dik → cezasız
    toe = L.toe_penalty(p, slope, lf)
    assert toe.item() == pytest.approx((0.85 + 0.85) / 4, abs=1e-6)


def test_default_loss_ignores_new_terms():
    p = torch.rand(32, 1); y = (torch.rand(32) > 0.5).float()
    s = torch.rand(32) * 40; g = torch.rand(32)
    L = PhysicsInformedLoss(lambda_phys=1.0)
    a, _ = L(p, y, s, g)
    b, comp = L(p, y, s, g, ky_g=torch.ones(32), log_flow=-3 * torch.ones(32))
    assert a.item() == pytest.approx(b.item()) and comp["newmark"] == 0 and comp["toe"] == 0
    L2 = PhysicsInformedLoss(lambda_phys=1.0, lambda_newmark=1.0, lambda_toe=1.0)
    c, comp = L2(p, y, s, g, ky_g=torch.ones(32), log_flow=-3 * torch.ones(32))
    assert c.item() > a.item() and comp["newmark"] > 0


def test_neural_model_spatial_end_to_end(tmp_path):
    from src.data_engineering.feature_matrix import build_feature_matrix, MODEL_FEATURES
    from src.evaluation.models import make_model
    rng = np.random.RandomState(0)
    n = 600
    df, _ = build_feature_matrix(
        elevation_m=rng.uniform(200, 2000, n), slope_deg=rng.uniform(0, 50, n),
        aspect_deg=rng.uniform(0, 360, n), litho_array=rng.choice([7, 10, 15], n),
        pga_array=rng.uniform(0.05, 1.0, n))
    cols = list(MODEL_FEATURES) + patch_columns()
    P = rng.randn(n, len(patch_columns())).astype(np.float32)
    X = np.column_stack([df[MODEL_FEATURES].to_numpy(np.float32), P])
    y = (df.slope_deg.to_numpy() > 25).astype(int)
    for name in ("spatial", "spatial_phys"):
        m = make_model(name, cols, epochs=2, device="cpu", checkpoint_dir=str(tmp_path / name))
        m.fit(X[:500], y[:500], X[500:], y[500:])
        p = m.predict(X[500:])
        assert p.shape == (100,) and np.isfinite(p).all()
