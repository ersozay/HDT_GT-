"""
Script 19: Pilot heyelanlar için gerçek topoğrafik kesit (DEM → 2B FEM geometrisi)

02_run_fem.py idealize kesit (H = 20 m, sabit eğim) kullanır. Bu betik, pilot
poligonların gerçek yamaç profilini Copernicus GLO-30 (30 m) DEM'den çıkarır ve
scripts/20_fem_crosscheck.py'nin Kratos ile çözeceği poligonu üretir.

Kesit yönü: poligon içindeki en yüksek (taç) ve en alçak (topuk) DEM noktalarından
geçen doğru; her iki uçtan poligon uzunluğunun yarısı kadar uzatılır. Profil
yamaç aşağı +x olacak şekilde yönlenir (FEM'de k_h yönü).

DEM: data/raw/dem30/Copernicus_DSM_COG_10_N37_00_E037_00_DEM.tif
  (ESA Copernicus GLO-30, açık lisans; s3://copernicus-dem-30m)
Çıktı: outputs/results/pilot_profiles.json

Kullanım: python3 scripts/19_pilot_profiles.py
"""
import sys
import json
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).parent.parent))
from config import INVENTORY_KML, DATA_RAW, OUTPUTS_DIR, PILOT_IDS

DEM30 = DATA_RAW / "dem30" / "Copernicus_DSM_COG_10_N37_00_E037_00_DEM.tif"
STEP_M = 10.0


def _sampler(dem_path):
    """UTM 37N (x, y) → bilineer DEM yüksekliği."""
    import rasterio
    import pyproj
    from scipy.ndimage import map_coordinates
    src = rasterio.open(dem_path)
    z = src.read(1).astype(float)
    inv = ~src.transform
    to_ll = pyproj.Transformer.from_crs(32637, 4326, always_xy=True).transform

    def f(x, y):
        lon, lat = to_ll(np.asarray(x), np.asarray(y))
        col, row = inv * (lon, lat)
        return map_coordinates(z, [np.asarray(row) - 0.5, np.asarray(col) - 0.5], order=1, mode="nearest")
    return f


def profile(poly_m, zf):
    from shapely.geometry import Point
    # poligon içinde 15 m ızgara → taç ve topuk
    x0, y0, x1, y1 = poly_m.bounds
    gx, gy = np.meshgrid(np.arange(x0, x1, 15.0), np.arange(y0, y1, 15.0))
    inside = np.array([poly_m.contains(Point(a, b)) for a, b in zip(gx.ravel(), gy.ravel())])
    px, py = gx.ravel()[inside], gy.ravel()[inside]
    pz = zf(px, py)
    head = np.array([px[pz.argmax()], py[pz.argmax()]])
    toe = np.array([px[pz.argmin()], py[pz.argmin()]])
    d = toe - head; Ls = np.linalg.norm(d); d /= Ls
    a = head - 0.5 * Ls * d; b = toe + 0.5 * Ls * d
    n = int(np.linalg.norm(b - a) // STEP_M) + 1
    t = np.linspace(0, 1, n)
    xs, ys = a[0] + t * (b - a)[0], a[1] + t * (b - a)[1]
    zs = zf(xs, ys)
    s = t * np.linalg.norm(b - a)
    inside_s = s[[poly_m.contains(Point(p, q)) for p, q in zip(xs, ys)]]
    return dict(s=s, z=zs, head=head, toe=toe, length=Ls,
                slide_s=(float(inside_s.min()), float(inside_s.max())) if len(inside_s) else None,
                ends_utm=[a.tolist(), b.tolist()])


def fem_polygon(s, z, n_surf=40):
    """Yüzey (sadeleştirilmiş) + taban: taban en alçak noktanın 0.5·(rölyef) altında, en az 20 m."""
    idx = np.unique(np.linspace(0, len(s) - 1, n_surf).round().astype(int))
    ss, zz = s[idx], z[idx]
    relief = zz.max() - zz.min()
    zb = zz.min() - max(0.5 * relief, 20.0)
    ss = ss - ss[0]; zz = zz - zb                     # taban y = 0
    surf = list(zip(ss.tolist(), zz.tolist()))
    # saat yönü tersine: sol-alt → sağ-alt → yüzey (sağdan sola)
    return [(0.0, 0.0), (float(ss[-1]), 0.0)] + surf[::-1], float(zb), float(relief)


def main():
    import geopandas as gpd
    if not DEM30.exists():
        sys.exit(f"DEM yok: {DEM30}\n  curl -L -o '{DEM30}' https://copernicus-dem-30m.s3.amazonaws.com/"
                 "Copernicus_DSM_COG_10_N37_00_E037_00_DEM/Copernicus_DSM_COG_10_N37_00_E037_00_DEM.tif")
    g = gpd.read_file(INVENTORY_KML)
    g = g[g.geom_type.isin(["Polygon", "MultiPolygon"])].reset_index(drop=True)
    gm = g.set_crs(4326, allow_override=True).to_crs(32637)
    zf = _sampler(DEM30)
    out = []
    for pid in PILOT_IDS:
        row = gm[g["Name"].astype(str) == str(pid)]
        if row.empty:
            sys.exit(f"Envanterde ID {pid} bulunamadı")
        poly = row.geometry.iloc[0]
        p = profile(poly, zf)
        poly_pts, zb, relief = fem_polygon(p["s"], p["z"])
        grad = np.degrees(np.arctan(np.abs(np.gradient(p["z"], p["s"]))))
        lo, hi = p["slide_s"] or (0, p["s"][-1])
        m = (p["s"] >= lo) & (p["s"] <= hi)
        mean_slide = float(np.degrees(np.arctan((p["z"][m][0] - p["z"][m][-1]) / (hi - lo)))) if m.sum() > 1 else None
        r = {"slope_id": pid, "area_m2": round(float(poly.area)), "slide_length_m": round(p["length"], 1),
             "profile_s_m": np.round(p["s"], 2).tolist(), "profile_z_m": np.round(p["z"], 2).tolist(),
             "slide_s_range_m": p["slide_s"], "ends_utm37n": p["ends_utm"],
             "relief_m": round(relief, 1), "base_elev_m": round(zb, 1),
             "mean_slope_in_slide_deg": round(mean_slide, 1) if mean_slide else None,
             "max_local_slope_deg": round(float(grad.max()), 1),
             "fem_polygon": [[round(x, 2), round(y, 2)] for x, y in poly_pts], "dem": DEM30.name}
        print(f"ID {pid}: alan {r['area_m2']} m², kesit {p['s'][-1]:.0f} m, rölyef {relief:.0f} m, "
              f"heyelan içi ort. eğim {r['mean_slope_in_slide_deg']}°, max yerel {r['max_local_slope_deg']}°")
        out.append(r)
    path = OUTPUTS_DIR / "results" / "pilot_profiles.json"
    path.write_text(json.dumps(out, indent=1, ensure_ascii=False))
    print(f"→ {path}")


if __name__ == "__main__":
    main()
