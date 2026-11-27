"""
Script 23: Dijital ikiz simülasyon sahnesi (etkileşimli sayfa verisi)

En yoğun heyelan kümesi çevresinde (varsayılan 37.74–37.86 °D, 37.76–37.92 °K,
~10 × 18 km) 3″ (~90 m) ızgarada:
  · P(heyelan) — PINN v2 (MLP) ve SpatialPhysicsNet (kat-0 modeli), 6 Şubat PGA
    alanının ölçek katsayıları için (0.25×–2×)
  · Kalıcı Newmark yer değiştirmesi Dₙ — her ölçek için (Pazarcık kaydı, rijit blok)
  · Dₙ(t) animasyonu — her iki olay, gerçek ölçekte (en yakın AFAD kaydı, 2 s adım)
  · Sentinel-2 L2A gerçek renk: 2022 Tem–Ağu (öncesi) ve 2023 Tem–Ağu (sonrası)
  · Gölgeli kabartma (DEM) ve envanter poligonları

Kullanım:
  python3 scripts/23_twin_scene.py [--no-satellite]
Çıktı: outputs/twin_scene/{scene.json, s2_pre.jpg, s2_post.jpg, hillshade.png}
"""
import sys
import json
import base64
import argparse
import importlib.util
from dataclasses import replace
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).parent.parent))

from config import DATA_RAW, MODELS_DIR, OUTPUTS_DIR, Z_REF_M
from src.data_engineering.regional_grid import load_regional_stack, stack_features, INV_PATH
from src.data_engineering.patches import load_grids, extract_patches, DEFAULT_RASTERS
from src.data_engineering.real_dataset import sample_raster
from src.data_engineering.strong_motion import EVENTS
from src.pinn.io import load_checkpoint

BOUNDS = (37.74, 37.76, 37.86, 37.92)
RES = 1.0 / 1200.0
FACTORS = [0.25, 0.5, 0.75, 1.0, 1.25, 1.5, 2.0]
OUT = OUTPUTS_DIR / "twin_scene"


def _script13():
    spec = importlib.util.spec_from_file_location("s13", Path(__file__).parent / "13_newmark_simulation.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def b64(a: np.ndarray) -> str:
    return base64.b64encode(np.ascontiguousarray(a).tobytes()).decode()


def q_prob(p):
    return np.clip(np.round(np.nan_to_num(p) * 255), 0, 255).astype(np.uint8)


def q_dn(dn_cm):
    """log10(Dn+0.1) ∈ [−1, 3] → 0–255 (0.1 cm … 10 m)."""
    return np.clip(np.round((np.log10(dn_cm + 0.1) + 1) / 4 * 255), 0, 255).astype(np.uint8)


def hillshade(z, res_m=90.0, az=315, alt=45):
    gy, gx = np.gradient(z, res_m)
    slope = np.arctan(np.hypot(gx, gy))
    aspect = np.arctan2(-gx, gy)
    a, e = np.radians(360 - az + 90), np.radians(alt)
    hs = np.sin(e) * np.cos(slope) + np.cos(e) * np.sin(slope) * np.cos(a - aspect)
    return np.clip(hs * 255, 0, 255).astype(np.uint8)


def satellite(period, shape, path, bounds=BOUNDS):
    """Sentinel-2 'visual' (TCI) mozaiği; karo başına en az bulutlu sahne."""
    import rasterio
    from rasterio.vrt import WarpedVRT
    from rasterio.transform import from_bounds
    from src.data_engineering.sentinel2 import search_scenes, best_scenes, GDAL_ENV
    from PIL import Image
    feats = search_scenes(bounds, period, max_cloud=10.0)
    tiles = best_scenes(feats, per_tile=2)
    out = np.zeros((3, *shape), np.uint8)
    dst = from_bounds(*bounds, shape[1], shape[0])
    used = []
    with rasterio.Env(**GDAL_ENV):
        for scenes in tiles.values():
            for s in scenes:
                with rasterio.open(s.assets["visual"]) as ds, WarpedVRT(
                        ds, crs="EPSG:4326", transform=dst, width=shape[1], height=shape[0],
                        nodata=0) as vrt:
                    a = vrt.read([1, 2, 3])
                fill = (out.sum(0) == 0) & (a.sum(0) > 0)
                out[:, fill] = a[:, fill]
                used.append({"id": s.id, "date": s.date, "cloud": s.cloud})
                if (out.sum(0) > 0).mean() > 0.995:
                    break
    Image.fromarray(np.moveaxis(out, 0, -1)).save(path, quality=85)
    return used


def inventory_rings():
    import geopandas as gpd
    from shapely.geometry import box
    g = gpd.read_file(INV_PATH)
    g = g[g.geom_type.isin(["Polygon", "MultiPolygon"])]
    g = g[g.intersects(box(*BOUNDS))]
    rings = []
    for geom in g.geometry:
        for poly in getattr(geom, "geoms", [geom]):
            rings.append([[round(x, 5), round(y, 5)] for x, y, *_ in poly.exterior.coords])
    return rings


def run(with_satellite=True):
    OUT.mkdir(parents=True, exist_ok=True)
    stack = load_regional_stack(RES, BOUNDS)
    h, w = stack.shape
    tr = stack.transform
    lon = (tr.c + (np.arange(w) + 0.5) * tr.a)[None, :].repeat(h, 0).ravel()
    lat = (tr.f + (np.arange(h) + 0.5) * tr.e)[:, None].repeat(w, 1).ravel()
    valid = stack.valid.ravel()
    print(f"Izgara {w}×{h} = {w*h:,} piksel")

    lm = load_checkpoint(MODELS_DIR / "best_model.pt", MODELS_DIR / "scaler.pkl",
                         MODELS_DIR / "threshold.json")
    sp_path = MODELS_DIR / "spatial" / "best_model.pt"
    ls = load_checkpoint(sp_path) if sp_path.exists() else None
    P_flat = extract_patches(load_grids(**DEFAULT_RASTERS), lon, lat).reshape(len(lon), -1) if ls else None

    s13 = _script13()
    recs = {ev: s13.load_records(ev) for ev in EVENTS}

    base = stack_features(stack, Z_REF_M)
    ky = base["ky_g"].to_numpy()
    pga0 = stack.pga.ravel()
    p_mlp, p_sp, dn_f = [], [], []
    for f in FACTORS:
        df = stack_features(replace(stack, pga=stack.pga * f), Z_REF_M)
        p_mlp.append(q_prob(np.where(valid, lm.predict(df[lm.feat_cols].to_numpy(np.float32)), 0)))
        if ls:
            n_tab = ls.model.n_tab
            X = np.column_stack([df[ls.feat_cols[:n_tab]].to_numpy(np.float32), P_flat])
            p_sp.append(q_prob(np.where(valid, ls.predict(X), 0)))
        d, *_ = s13.simulate(lat, lon, ky, pga0 * f, recs["pazarcik"])
        dn_f.append(q_dn(d * 100))
        print(f"  PGA ×{f}: P̄_MLP={p_mlp[-1][valid].mean()/255:.3f}  Dₙ>10 cm %{(d[valid] > 0.1).mean()*100:.1f}")

    anim = {}
    for ev in EVENTS:
        pga_ev = np.nan_to_num(sample_raster(DATA_RAW / f"pga_{EVENTS[ev]['usgs_id']}.tif", lon, lat), nan=0.01)
        d, st, dist, times, H = s13.simulate(lat, lon, ky, pga_ev, recs[ev], history=True)
        times, H = times[::2], H[::2]           # 4 s adım — sayfa boyutu için
        st_u, cnt = np.unique(st, return_counts=True)
        anim[ev] = {"times": [round(float(t), 1) for t in times], "frames": b64(q_dn(H * 100)),
                    "station": str(st_u[cnt.argmax()]), "station_km": round(float(np.median(dist)), 1),
                    "mw": EVENTS[ev]["mw"], "origin": EVENTS[ev]["origin"],
                    "pga": b64(pga_ev.astype(np.float32))}
        print(f"  {ev}: {len(times)} kare, istasyon {anim[ev]['station']}")

    from PIL import Image
    Image.fromarray(hillshade(stack.elevation)).save(OUT / "hillshade.png")
    sat = {}
    if with_satellite:
        shape = (h * 6, w * 6)    # ~15 m piksel
        for key, period in (("pre", "2022-07-01T00:00:00Z/2022-08-31T23:59:59Z"),
                               ("post", "2023-07-01T00:00:00Z/2023-08-31T23:59:59Z")):
            try:
                sat[key] = satellite(period, shape, OUT / f"s2_{key}.jpg")
                print(f"  Sentinel-2 {key}: {sat[key]}")
            except Exception as e:      # ağ yoksa sahne yine üretilir (kabartma tabanlı)
                print(f"  Sentinel-2 {key} alınamadı: {e}")

    scene = {
        "bounds": BOUNDS, "w": w, "h": h, "res_deg": RES, "factors": FACTORS,
        "valid": b64(valid.astype(np.uint8)),
        "slope": b64(stack.slope.ravel().astype(np.float32)),
        "ky": b64(ky.astype(np.float32)), "pga": b64(pga0.astype(np.float32)),
        "elev": b64(stack.elevation.ravel().astype(np.float32)),
        "p_mlp": [b64(a) for a in p_mlp], "p_spatial": [b64(a) for a in p_sp],
        "dn_factor": [b64(a) for a in dn_f], "anim": anim,
        "threshold_mlp": lm.threshold, "inventory": inventory_rings(), "satellite": sat,
        "model_mlp": lm.meta.get("model_version"), "has_spatial": bool(ls),
    }
    (OUT / "scene.json").write_text(json.dumps(scene))
    print(f"Yazıldı: {OUT/'scene.json'} ({(OUT/'scene.json').stat().st_size/1e6:.1f} MB)")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--no-satellite", action="store_true")
    run(not ap.parse_args().no_satellite)
