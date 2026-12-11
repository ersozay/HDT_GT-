"""Kratos sarmalayıcısı (src/fem/kratos_ssr.py). Yalnız .venv_fem'de koşar:
.venv_fem/bin/python -m pytest tests/test_fem_kratos.py -q"""
import numpy as np
import pytest

pytest.importorskip("KratosMultiphysics.GeoMechanicsApplication")
pytest.importorskip("gmsh")

from src.fem.ssr_fem import SlopeGeometry, Material
from src.fem import kratos_ssr


def test_mesh_counterclockwise_and_boundaries(tmp_path):
    g = SlopeGeometry(height=10, slope_deg=30, depth_factor=1.5)
    nodes, tris = kratos_ssr._mesh_isolated(kratos_ssr.slope_polygon(g), 2.0, tmp_path / "m.npz")
    a, b, c = (nodes[tris[:, k]] for k in range(3))
    area2 = (b[:, 0] - a[:, 0]) * (c[:, 1] - a[:, 1]) - (b[:, 1] - a[:, 1]) * (c[:, 0] - a[:, 0])
    assert (area2 > 0).all()
    # kenar ortası düğümü gerçekten 0-1 kenarının ortasında (gmsh ↔ Kratos sıra uyumu)
    assert np.allclose(nodes[tris[:, 3]], 0.5 * (a + b), atol=1e-6)
    kratos_ssr._write_mdpa(tmp_path / "m.mdpa", nodes, tris)
    assert "UPwSmallStrainElement2D6N" in (tmp_path / "m.mdpa").read_text()


@pytest.mark.slow
def test_griffiths_lane_example1_kratos(tmp_path):
    # B&M FS = 1.38; Kratos c-φ, 1000 Newton iterasyonu: h = 1 m → 1.36 (100 iterasyonda 1.30)
    g = SlopeGeometry(height=10, slope_deg=26.565, depth_factor=1.0)
    r = kratos_ssr.run(g, Material(c=10, phi_deg=20, gamma=20, E=1e5, nu=0.3), tmp_path, h=2.0)
    assert 1.25 <= r.fs <= 1.42
    srf = [h[1] for h in r.history]
    assert all(np.diff(srf) > 0)      # c-φ indirgeme monoton
