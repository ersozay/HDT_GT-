"""Fizik çekirdeği: sonsuz şev, kritik ivme, Newmark — bilinen değerlerle."""
import numpy as np
import pytest

from src.geomechanics.mohr_coulomb import StaticFS, CriticalAcceleration, DynamicFS
from src.geomechanics.newmark import NewmarkDisplacement, LandslideLabel


def test_cohesionless_infinite_slope_equals_tan_ratio():
    # c' = 0, kuru: FS = tanφ / tanθ (ders kitabı sonucu)
    fs = StaticFS(0.0, 32.0, 18.0, 5.0, 28.0)
    assert fs == pytest.approx(np.tan(np.deg2rad(32)) / np.tan(np.deg2rad(28)), rel=1e-9)


def test_static_fs_hand_calculation():
    # c'=15, φ'=28, γ=19, z=8, θ=22 → elle: (15 + 152·cos²22·tan28) / (152·sin22·cos22)
    t, p = np.deg2rad(22), np.deg2rad(28)
    expected = (15 + 152 * np.cos(t) ** 2 * np.tan(p)) / (152 * np.sin(t) * np.cos(t))
    assert StaticFS(15.0, 28.0, 19.0, 8.0, 22.0) == pytest.approx(expected, rel=1e-9)


def test_pore_pressure_reduces_fs():
    assert StaticFS(10, 30, 19, 5, 30, u=20) < StaticFS(10, 30, 19, 5, 30, u=0)


def test_critical_acceleration_nonnegative_and_formula():
    assert CriticalAcceleration(0.8, 30.0) == 0.0
    assert CriticalAcceleration(1.5, 30.0) == pytest.approx(0.5 * 0.5)


def test_dynamic_fs_equals_static_at_zero_pga():
    assert DynamicFS(10, 30, 19, 5, 30, 0.0) == pytest.approx(StaticFS(10, 30, 19, 5, 30))


def test_jibson2007_known_value():
    # Jibson (2007) Denk. 6, Ky/amax = 0.5: log Dn = 0.215 + log[(0.5)^2.341 (0.5)^-1.438]
    expected_cm = 10 ** (0.215 + np.log10(0.5 ** 2.341 * 0.5 ** -1.438))
    assert NewmarkDisplacement(0.2, 0.4) * 100 == pytest.approx(expected_cm, rel=1e-9)


def test_newmark_zero_below_ky_and_monotone_in_pga():
    assert NewmarkDisplacement(0.3, 0.25) == 0.0
    pga = np.linspace(0.05, 1.5, 60)
    dn = NewmarkDisplacement(np.full_like(pga, 0.15), pga)
    assert np.all(np.diff(dn) >= -1e-12)


def test_newmark_monotone_decreasing_in_ky():
    ky = np.linspace(0.02, 0.6, 40)
    dn = NewmarkDisplacement(ky, np.full_like(ky, 0.6))
    assert np.all(np.diff(dn) <= 1e-12)


def test_label_threshold_10cm():
    assert list(LandslideLabel(np.array([0.05, 0.10, 0.2]))) == [0, 1, 1]


def test_rigid_block_rectangular_pulse_analytic():
    # Dikdörtgen darbe: a = A (T süre), sonra 0. Kapalı form:
    #   D = ½·(A − Kᵧ)·A·g·T² / Kᵧ
    from src.geomechanics.newmark_ts import rigid_block, G
    A, ky, T, dt = 0.5, 0.2, 0.4, 1e-4
    acc = np.concatenate([np.full(int(T / dt), A), np.zeros(int(3.0 / dt))])
    d, _, _ = rigid_block(acc, dt, np.array([ky, 0.6]))
    assert d[0] == pytest.approx(0.5 * (A - ky) * A * G * T ** 2 / ky, rel=2e-3)
    assert d[1] == 0.0          # Kᵧ > A → kayma yok


def test_rigid_block_monotone_in_scale():
    from src.geomechanics.newmark_ts import rigid_block_both_directions
    rng = np.random.RandomState(0)
    acc = rng.normal(0, 0.15, 4000)
    d, _, _ = rigid_block_both_directions([acc], 0.01, np.full(3, 0.1), np.array([0.5, 1.0, 2.0]))
    assert d[0] <= d[1] <= d[2]


def test_flat_ground_has_finite_ky_and_no_displacement():
    # θ → 0 limiti: Ky = c'/(γz) + tanφ' (u = 0); düz arazi kaymaz
    import numpy as np
    from src.geomechanics.newmark import NewmarkDisplacement
    for th in (0.0, 1e-5):
        ky = float(CriticalAcceleration(StaticFS(10.0, 30.0, 19.0, 5.0, th), th))
        assert ky == pytest.approx(10.0 / (19.0 * 5.0) + np.tan(np.deg2rad(30.0)), rel=1e-4)
        assert float(NewmarkDisplacement(ky, 0.5)) == 0.0


def test_dynamic_fs_reduces_normal_stress():
    # c'=10, φ'=30°, γ=19, z=5, θ=30°, kh=0.3 — elle hesap:
    # N = 95·(0.75 − 0.3·0.4330) = 58.91 ; τ_R = 10 + 58.91·tan30 = 44.01
    # T = 95·0.4330 + 0.3·95·0.75 = 62.51 → FS = 0.704
    assert DynamicFS(10, 30, 19, 5, 30, 0.3) == pytest.approx(0.704, abs=2e-3)


def test_jibson2007_arias_equations():
    from src.geomechanics.newmark import NewmarkDisplacementIa
    # Denk. 9: log Dn = 2.401·log(1) − 3.481·log(0.1) − 3.230 = 0.251 → 1.78 cm
    assert NewmarkDisplacementIa(0.1, 1.0) * 100 == pytest.approx(10 ** 0.251, rel=1e-3)
    # Denk. 10: log Dn = 0.561·log(1) − 3.833·log(0.25) − 1.474 → 6.82 cm
    assert NewmarkDisplacementIa(0.1, 1.0, pga_g=0.4) * 100 == pytest.approx(6.82, rel=1e-2)
    # Ky ≥ amax → kayma yok
    assert NewmarkDisplacementIa(0.5, 1.0, pga_g=0.4) == 0.0
