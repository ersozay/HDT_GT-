"""
Script 20: FEM çapraz doğrulama — kendi SSR çözücümüz vs Kratos (PLAXIS benzeri) vs Bishop LEM

Jüri sorusu: "Kendi yazdığınız FEM kodu doğru mu?" Bu betik aynı problemi üç
bağımsız yöntemle çözer:
  1. Kendi çözücü  — src/fem/ssr_fem.py (Griffiths & Lane 1999, 8 düğümlü dörtgen, viskoplastik SSR)
  2. Kratos        — src/fem/kratos_ssr.py (Deltares GeoMechanics, 6 düğümlü üçgen, Newton +
                     c-φ indirgeme; PLAXIS "Safety" fazının açık kaynak karşılığı)
  3. Bishop LEM    — pyslope (basitleştirilmiş Bishop, dairesel kayma; Slide2 benzeri)
  (+ sonsuz şev, outputs/results/fem_pilots.json'dan)

Durumlar:
  A. Griffiths & Lane (1999) Örnek 1 (literatür: Bishop & Morgenstern FS = 1.38)
  B. Pilot ID 1327 / 1353, idealize kesit (02_run_fem.py ile aynı geometri):
     statik FS ve psödo-statik K_y (FS(k_h) = 1)
  C. Pilot gerçek DEM kesiti (scripts/19_pilot_profiles.py) — yalnız Kratos (keyfi geometri)

Ortam: .venv_fem (scripts/setup_fem_env.sh). Kratos koşuları paralel süreçlerde.
Kullanım:
  .venv_fem/bin/python scripts/20_fem_crosscheck.py [--fine] [--workers 10]   # --fine: G&L h = 0.5 m (uzun)
Çıktılar: outputs/results/fem_crosscheck.json, outputs/figures/fem_xcheck_*.png
"""
import sys
import json
import time
import argparse
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).parent.parent))
from config import FIGURES_DIR, OUTPUTS_DIR
from src.fem.ssr_fem import SlopeGeometry, Material, SlopeSSR
from src.fem import kratos_ssr

WORK = OUTPUTS_DIR / "fem" / "kratos"
RES = OUTPUTS_DIR / "results"
LIT_GL = 1.38      # Bishop & Morgenstern, Griffiths & Lane (1999) Tablo 1
H_SLOPE, D_FACTOR = 20.0, 1.5
INK, MUTED, GRID = "#0b0b0b", "#52514e", "#ecebe7"
C_OWN, C_KRATOS, C_BISHOP, C_INF = "#2a78d6", "#eb6834", "#1baf7a", "#eda100"   # kategorik sıra 1–4


def bishop(g: SlopeGeometry, m: Material) -> float:
    """pyslope Bishop; D·H altına rijit kaya (FEM'in sabit tabanı ile aynı sınır)."""
    from pyslope import Slope, Material as PM
    s = Slope(height=g.height, angle=g.slope_deg, length=None)
    s.set_materials(PM(unit_weight=m.gamma, friction_angle=m.phi_deg, cohesion=m.c,
                       depth_to_bottom=g.depth_factor * g.height, name="zemin"),
                    PM(unit_weight=m.gamma, friction_angle=45, cohesion=5000,
                       depth_to_bottom=g.depth_factor * g.height + 100, name="kaya"))
    s.update_analysis_options(slices=50, iterations=5000)
    s.analyse_slope()
    return float(s.get_min_FOS())


def own(g, m, kh=0.0):
    fs, _, _ = SlopeSSR(g, m, max_iter=1000).factor_of_safety(kh=kh, lo=0.5, hi=4.0, tol=0.01)
    return float(fs)


def _kratos_job(job):
    """Süreç havuzu işçisi: (etiket, geometri, malzeme, k_h, h) → (etiket, FS | None, sonuç | None, süre)."""
    tag, geom, mat, kh, h = job
    t = time.time()
    try:
        r = kratos_ssr.run(geom, mat, WORK / tag, kh=kh, h=h)
        return tag, r.fs, r, time.time() - t
    except RuntimeError:          # hiçbir c-φ adımı yakınsamadı → FS ≤ ~1
        return tag, None, None, time.time() - t


def run_kratos_jobs(jobs, workers):
    """Kratos koşuları birbirinden bağımsız ve tek iş parçacıklı → paralel süreçler."""
    import multiprocessing as mp
    from concurrent.futures import ProcessPoolExecutor, as_completed
    out = {}
    with ProcessPoolExecutor(max_workers=workers, mp_context=mp.get_context("spawn")) as ex:
        futs = [ex.submit(_kratos_job, j) for j in jobs]
        for f in as_completed(futs):
            tag, fs, r, dt = f.result()
            print(f"  Kratos {tag}: " + (f"FS = {fs:.3f} ({r.n_elems} eleman" if fs else "FS ≤ ~1 (adım yakınsamadı"
                                         ) + f", {dt:.0f} s)", flush=True)
            out[tag] = (fs, r)
    return out


def ky_from_curve(khs, fss):
    """FS(k_h) ≥ 1 noktalarına doğru → FS = 1 kesişimi."""
    k = [(a, b) for a, b in zip(khs, fss) if b is not None]
    if len(k) < 2:
        return None
    a, b = np.polyfit([x for x, _ in k], [y for _, y in k], 1)
    return float((1.0 - b) / a)


# ------------------------------------------------------------------ grafikler
def _ax_style(ax):
    for s in ("top", "right"):
        ax.spines[s].set_visible(False)
    for s in ("left", "bottom"):
        ax.spines[s].set_color("#c9c8c2")
    ax.tick_params(colors=MUTED); ax.grid(color=GRID, lw=0.8); ax.set_axisbelow(True)


def plot_fs_comparison(rows):
    import matplotlib; matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    methods = [("own", "Kendi SSR-FEM", C_OWN), ("kratos", "Kratos c-φ (PLAXIS benzeri)", C_KRATOS),
               ("bishop", "Bishop LEM (pyslope)", C_BISHOP), ("infinite", "Sonsuz şev", C_INF)]
    fig, ax = plt.subplots(figsize=(9, 4.8))
    w = 0.19
    for j, (key, lab, col) in enumerate(methods):
        xs, ys = [], []
        for i, r in enumerate(rows):
            if r.get(key) is not None:
                xs.append(i + (j - 1.5) * w); ys.append(r[key])
        ax.bar(xs, ys, width=w - 0.02, color=col, label=lab, zorder=2)
        for x, y in zip(xs, ys):
            ax.text(x, y + 0.02, f"{y:.2f}", ha="center", va="bottom", fontsize=8, color=INK)
    for i, r in enumerate(rows):
        if r.get("literature"):
            ax.hlines(r["literature"], i - 2 * w, i + 2 * w, color=INK, lw=1.2, ls="--", zorder=3)
            ax.text(i + 2 * w, r["literature"], f" B&M {r['literature']}", va="center", fontsize=8, color=MUTED)
    ax.axhline(1.0, color=MUTED, lw=1, ls=":")
    ax.set_xticks(range(len(rows)), [r["label"] for r in rows], color=INK)
    ax.set_ylabel("Güvenlik faktörü FS (statik)", color=MUTED)
    ax.set_title("Üç bağımsız yöntemle statik FS", loc="left", fontsize=12, color=INK)
    _ax_style(ax); ax.grid(axis="x", visible=False)
    ax.legend(frameon=False, fontsize=8.5, loc="upper left", ncol=2)
    ax.set_ylim(0, max(max(r.get(k) or 0 for k, _, _ in methods) for r in rows) * 1.25)
    fig.tight_layout(); fig.savefig(FIGURES_DIR / "fem_xcheck_fs_comparison.png", dpi=170); plt.close(fig)


def plot_mechanism(res, title, fname, slide=None):
    import matplotlib; matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    import matplotlib.tri as mtri
    tri = mtri.Triangulation(res.nodes[:, 0], res.nodes[:, 1], res.tris[:, :3])
    u = res.u_mech; um = np.hypot(u[:, 0], u[:, 1]); um = um / max(um.max(), 1e-12)
    span = np.ptp(res.nodes[:, 0])
    fig, ax = plt.subplots(figsize=(10, 4.4 if span < 200 else 4.0))
    cs = ax.tricontourf(tri, um, levels=14, cmap="Oranges")
    ax.triplot(tri, color="white", lw=0.15, alpha=0.5)
    if slide:
        ax.axvspan(*slide, color=INK, alpha=0.06, lw=0)
        ax.text(np.mean(slide), res.nodes[:, 1].max() * 1.02, "envanter poligonu", ha="center",
                fontsize=8.5, color=MUTED)
    cb = fig.colorbar(cs, ax=ax, shrink=0.6); cb.ax.tick_params(colors=MUTED)
    cb.set_label("artımsal |u| (normalize)", color=MUTED, fontsize=8.5)
    ax.set_aspect("equal"); ax.set_xlabel("x (m)", color=MUTED); ax.set_ylabel("y (m)", color=MUTED)
    ax.tick_params(colors=MUTED)
    for s in ax.spines.values():
        s.set_color("#c9c8c2")
    ax.set_title(f"{title}\nKratos c-φ indirgeme · FS = {res.fs:.2f} · {res.n_elems} adet 6 düğümlü üçgen",
                 loc="left", fontsize=10.5, color=INK)
    fig.tight_layout(); fig.savefig(FIGURES_DIR / fname, dpi=160); plt.close(fig)


def plot_msf_curves(curves):
    """PLAXIS'teki ΣMsf – yer değiştirme eğrisinin karşılığı."""
    import matplotlib; matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    fig, ax = plt.subplots(figsize=(8, 4.8))
    cols = [C_OWN, C_KRATOS, C_BISHOP, C_INF]
    for (lab, hist), col in zip(curves, cols):
        u = np.array([h[2] for h in hist]) * 1000; f = np.array([h[1] for h in hist])
        ax.plot(u, f, "-o", color=col, lw=2, ms=4, mec="white", mew=1)
        ax.text(u[-1], f[-1], f"  {lab} ({f[-1]:.2f})", fontsize=8.5, color=INK, va="center")
    ax.set_xlabel("Maks. yer değiştirme |u| (mm), aşama 2", color=MUTED)
    ax.set_ylabel("ΣMsf (= SRF)", color=MUTED)
    ax.set_title("Kratos c-φ indirgeme: ΣMsf – yer değiştirme (plato = FS)", loc="left", fontsize=11.5, color=INK)
    _ax_style(ax); ax.set_xscale("log")
    fig.tight_layout(); fig.savefig(FIGURES_DIR / "fem_xcheck_msf_curves.png", dpi=170); plt.close(fig)


def plot_kh(pilots):
    import matplotlib; matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    fig, axes = plt.subplots(1, len(pilots), figsize=(11, 4.4), sharey=True)
    for ax, p in zip(np.atleast_1d(axes), pilots):
        ko = [d["kh"] for d in p["own_fs_vs_kh"]]; fo = [d["fs"] for d in p["own_fs_vs_kh"]]
        ax.plot(ko, fo, "-o", color=C_OWN, lw=2, ms=6, mec="white", mew=1.2)
        ax.text(ko[-1], fo[-1], "  Kendi SSR", fontsize=8.5, color=INK, va="center")
        kk = [(a, b) for a, b in zip(p["kratos_kh"], p["kratos_fs_kh"]) if b is not None]
        if kk:
            ax.plot(*zip(*kk), "-s", color=C_KRATOS, lw=2, ms=6, mec="white", mew=1.2)
            ax.text(kk[-1][0], kk[-1][1], "  Kratos", fontsize=8.5, color=INK, va="center")
        ax.axhline(1, color=MUTED, ls=":", lw=1)
        for k, col, lab in ((p["ky_own"], C_OWN, "K_y,SSR"), (p["ky_kratos"], C_KRATOS, "K_y,Kratos"),
                            (p["ky_infinite"], C_INF, "K_y,sonsuz")):
            if k:
                ax.axvline(k, color=col, lw=1, alpha=0.7)
        ax.set_title(f"ID {p['slope_id']} — K_y: SSR {p['ky_own']:.3f} g · Kratos "
                     f"{p['ky_kratos'] if p['ky_kratos'] is None else round(p['ky_kratos'], 3)} g · "
                     f"sonsuz {p['ky_infinite']:.3f} g", loc="left", fontsize=9.5, color=INK)
        ax.set_xlabel("k_h (g)", color=MUTED); _ax_style(ax)
    np.atleast_1d(axes)[0].set_ylabel("FS", color=MUTED)
    fig.tight_layout(); fig.savefig(FIGURES_DIR / "fem_xcheck_fs_kh.png", dpi=170); plt.close(fig)


def plot_profiles(profiles):
    import matplotlib; matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    fig, axes = plt.subplots(len(profiles), 1, figsize=(10, 3.2 * len(profiles)))
    for ax, p in zip(np.atleast_1d(axes), profiles):
        s, z = np.array(p["profile_s_m"]), np.array(p["profile_z_m"])
        ax.fill_between(s, z.min() - 30, z, color="#e6e4dd", lw=0)
        ax.plot(s, z, color=INK, lw=1.5)
        if p["slide_s_range_m"]:
            m = (s >= p["slide_s_range_m"][0]) & (s <= p["slide_s_range_m"][1])
            ax.plot(s[m], z[m], color=C_KRATOS, lw=3.5)
            ax.text(s[m].mean(), z[m].max() + 15, "heyelan (envanter)", color=INK, fontsize=8.5, ha="center")
        ax.set_title(f"ID {p['slope_id']} — Copernicus GLO-30 kesiti · rölyef {p['relief_m']:.0f} m · "
                     f"heyelan içi ort. eğim {p['mean_slope_in_slide_deg']}°", loc="left", fontsize=10, color=INK)
        ax.set_aspect("equal"); ax.set_ylabel("kot (m)", color=MUTED); _ax_style(ax)
    np.atleast_1d(axes)[-1].set_xlabel("kesit boyunca mesafe (m)", color=MUTED)
    fig.tight_layout(); fig.savefig(FIGURES_DIR / "fem_xcheck_dem_profiles.png", dpi=170); plt.close(fig)


# ------------------------------------------------------------------ ana akış
def _material(lith):
    return Material(c=lith["c_prime"], phi_deg=lith["phi_prime"], gamma=lith["gamma"],
                    E=lith["E_mpa"] * 1e3, nu=lith["nu"])


def main(fine=False, workers=6):
    FIGURES_DIR.mkdir(parents=True, exist_ok=True)
    from src.geomechanics.lithology import LITHOLOGY_TABLE
    import importlib.util       # pilot tanımları tek kaynaktan: 02_run_fem.PILOT_PARAMS
    spec = importlib.util.spec_from_file_location("run_fem", Path(__file__).parent / "02_run_fem.py")
    mod = importlib.util.module_from_spec(spec); spec.loader.exec_module(mod)
    pilot_params = mod.PILOT_PARAMS
    fem_pilots = {p["slope_id"]: p for p in json.loads((RES / "fem_pilots.json").read_text())}
    prof_path = RES / "pilot_profiles.json"
    profiles = json.loads(prof_path.read_text()) if prof_path.exists() else []

    # --- Kratos işleri (hepsi bağımsız)
    g_gl = SlopeGeometry(height=10, slope_deg=26.565, depth_factor=1.0, nx_crest=10, nx_slope=20, ny=10)
    m_gl = Material(c=10.0, phi_deg=20, gamma=20, E=1e5, nu=0.3)
    hs = [2.0, 1.0, 0.5] if fine else [2.0, 1.0]
    jobs = [(f"gl_h{h}", g_gl, m_gl, 0.0, h) for h in hs]
    khs = {}
    for sid, pp in pilot_params.items():
        m = _material(LITHOLOGY_TABLE[pp["litho_id"]])
        g = SlopeGeometry(height=H_SLOPE, slope_deg=pp["theta_deg"], depth_factor=D_FACTOR)
        ky = fem_pilots[sid]["ky_fem_g"]
        # c-φ indirgeme yalnız FS > 1'i ölçer → noktalar K_y'nin altında, doğru FS = 1'e uzatılır
        khs[sid] = [0.0, round(0.3 * ky, 3), round(0.6 * ky, 3)]
        jobs += [(f"pilot{sid}_kh{k}", g, m, k, None) for k in khs[sid]]
    for pr in profiles:
        m = _material(LITHOLOGY_TABLE[pilot_params[pr["slope_id"]]["litho_id"]])
        jobs.append((f"pilot{pr['slope_id']}_dem", [tuple(p) for p in pr["fem_polygon"]], m, 0.0, None))
    print(f"Kratos: {len(jobs)} koşu, {workers} paralel süreç")
    kr = run_kratos_jobs(jobs, workers)

    out = {"software": {"kratos": "KratosMultiphysics GeoMechanicsApplication 10.4.4",
                        "lem": "pyslope 1.4.0 (Bishop simplified)", "mesher": "gmsh 4.15.2"},
           "kratos_settings": {"elements": "UPwSmallStrainElement2D6N", "law": "GeoMohrCoulombLawPlaneStrain",
                               "dilatancy_deg": 0, "max_newton_iterations": 1000, "residual_rel_tol": 0.01}}
    rows, curves = [], []

    # --- A. Griffiths & Lane Örnek 1
    print("\n[A] Griffiths & Lane (1999) Örnek 1")
    t = time.time(); fs_own = own(g_gl, m_gl); print(f"  Kendi SSR: FS = {fs_own:.3f} ({time.time() - t:.0f} s)")
    fs_b = bishop(g_gl, m_gl); print(f"  Bishop:    FS = {fs_b:.3f}")
    mesh_study = [{"h_m": h, "elements": kr[f"gl_h{h}"][1].n_elems if kr[f"gl_h{h}"][1] else None,
                   "fs": kr[f"gl_h{h}"][0]} for h in hs]
    fs_k, r_gl = kr["gl_h1.0"]
    out["griffiths_lane"] = {"own": fs_own, "kratos": fs_k, "bishop": fs_b, "literature": LIT_GL,
                             "kratos_mesh_study": mesh_study}
    rows.append({"label": "G&L Örnek 1", "own": fs_own, "kratos": fs_k, "bishop": fs_b, "literature": LIT_GL})
    if r_gl:
        curves.append(("G&L Örnek 1", r_gl.history))
        plot_mechanism(r_gl, "Griffiths & Lane (1999) Örnek 1 — göçme mekanizması", "fem_xcheck_gl_mechanism.png")

    # --- B. Pilotlar, idealize kesit
    pilots = []
    for sid, pp in pilot_params.items():
        print(f"\n[B] ID {sid} idealize kesit")
        lith = LITHOLOGY_TABLE[pp["litho_id"]]; m = _material(lith)
        g = SlopeGeometry(height=H_SLOPE, slope_deg=pp["theta_deg"], depth_factor=D_FACTOR)
        fp = fem_pilots[sid]
        fs_b = bishop(g, m); print(f"  Bishop: FS = {fs_b:.3f}")
        fss = [kr[f"pilot{sid}_kh{k}"][0] for k in khs[sid]]
        fs_k, r = kr[f"pilot{sid}_kh0.0"]
        ky_k = ky_from_curve(khs[sid], fss)
        print(f"  K_y: SSR {fp['ky_fem_g']:.3f} g, Kratos {ky_k if ky_k is None else round(ky_k, 3)} g, "
              f"sonsuz şev {fp['ky_infinite_slope_g']:.3f} g")
        p = {"slope_id": sid, "lithology": lith["description"], "theta_deg": pp["theta_deg"],
             "own": fp["fs_fem"], "kratos": fs_k, "bishop": fs_b, "infinite": fp["fs_infinite_slope"],
             "ky_own": fp["ky_fem_g"], "ky_kratos": ky_k, "ky_infinite": fp["ky_infinite_slope_g"],
             "kratos_kh": khs[sid], "kratos_fs_kh": fss, "own_fs_vs_kh": fp["fs_vs_kh"]}
        pilots.append(p)
        rows.append({"label": f"ID {sid}\n{lith['description']}, {pp['theta_deg']:.0f}°",
                     **{k: p[k] for k in ("own", "kratos", "bishop", "infinite")}})
        if r:
            curves.append((f"ID {sid}", r.history))
            plot_mechanism(r, f"ID {sid} · {lith['description']}, θ = {pp['theta_deg']:.0f}° — idealize kesit",
                           f"fem_xcheck_{sid}_mechanism.png")
    out["pilots_idealized"] = pilots

    # --- C. Gerçek DEM kesiti (homojen zemin)
    real = []
    if profiles:
        plot_profiles(profiles)
        for pr in profiles:
            sid = pr["slope_id"]
            lith = LITHOLOGY_TABLE[pilot_params[sid]["litho_id"]]
            fs_k, r = kr[f"pilot{sid}_dem"]
            real.append({"slope_id": sid, "kratos": fs_k, "relief_m": pr["relief_m"],
                         "mean_slope_in_slide_deg": pr["mean_slope_in_slide_deg"],
                         "max_local_slope_deg": pr["max_local_slope_deg"],
                         "elements": r.n_elems if r else None,
                         "note": None if fs_k else "c-φ indirgeme hiç ilerleyemedi: proxy parametrelerle FS ≤ ~1"})
            if r:
                off = pr["profile_s_m"][0]
                sl = [v - off for v in pr["slide_s_range_m"]] if pr["slide_s_range_m"] else None
                plot_mechanism(r, f"ID {sid} — gerçek topoğrafya (GLO-30), homojen {lith['description']}",
                               f"fem_xcheck_{sid}_dem_mechanism.png", slide=sl)
    else:
        print("\n[C] atlandı: önce python3 scripts/19_pilot_profiles.py")
    out["pilots_dem_profile"] = real

    plot_fs_comparison(rows)
    plot_msf_curves(curves)
    plot_kh(pilots)
    (RES / "fem_crosscheck.json").write_text(json.dumps(out, indent=2, ensure_ascii=False))
    print(f"\n→ {RES / 'fem_crosscheck.json'}")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--fine", action="store_true", help="G&L ağ çalışmasına h = 0.5 m ekle (uzun)")
    ap.add_argument("--workers", type=int, default=6, help="paralel Kratos süreci")
    a = ap.parse_args()
    main(a.fine, a.workers)
