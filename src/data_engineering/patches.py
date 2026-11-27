"""
Mekânsal patch çıkarıcı (SpatialPhysicsNet CNN kolu için).

Her örnek noktası için k×k (varsayılan 11×11) pencere, 4 kanal:
  0. DEM — merkeze göre bağıl kot, (z − z_merkez) / 100 m
  1. Eğim — derece / 45
  2. Akış birikimi — log10(A_km²)  (scripts/12 → layers/flow_acc_km2.tif)
  3. PGA gradyanı — |∇PGA| (g/km), ShakeMap ızgarası DEM ızgarasına çift doğrusal

Izgara: data/processed/layers (3″ ≈ 90 m) → 11×11 ≈ 1 km × 1 km pencere.
Not: ShakeMap PGA ~900 m çözünürlüklü olduğundan PGA gradyanı pencere içinde
neredeyse sabittir; kanal bölgesel eğilimi taşır, yamaç ölçeğini değil.
Kenara düşen pencereler kenar değeriyle doldurulur (np.pad mode="edge").
"""
from __future__ import annotations

from pathlib import Path

import numpy as np

from config import DATA_PROCESSED, DATA_RAW

CHANNELS = ("dem_rel", "slope", "log_flow", "pga_grad")


DEFAULT_RASTERS = dict(dem_path=DATA_PROCESSED / "layers" / "dem_clip.tif",
                       slope_path=DATA_PROCESSED / "slope_deg.tif",
                       flow_path=DATA_PROCESSED / "layers" / "flow_acc_km2.tif",
                       pga_path=DATA_RAW / "pga_kahramanmaras_20230206.tif")


def patch_columns(size: int = 11) -> list[str]:
    """Düzleştirilmiş patch sütun adları (kanal-öncelikli, C·k·k)."""
    return [f"patch_{c}_{i}" for c in CHANNELS for i in range(size * size)]


def load_grids(dem_path, slope_path, flow_path, pga_path):
    """4 kanal ızgarasını ortak DEM ızgarasında (dem_path) yükler."""
    import rasterio
    from rasterio.warp import reproject, Resampling
    from rasterio.windows import from_bounds

    with rasterio.open(dem_path) as r:
        dem = r.read(1).astype(np.float32)
        tr, crs, b = r.transform, r.crs, r.bounds
    with rasterio.open(flow_path) as r:
        flow = r.read(1).astype(np.float32)
    assert flow.shape == dem.shape, "akış ve DEM aynı ızgarada olmalı"
    with rasterio.open(slope_path) as r:
        win = from_bounds(*b, transform=r.transform).round_offsets().round_lengths()
        slope = r.read(1, window=win, boundless=True, fill_value=0).astype(np.float32)
    assert slope.shape == dem.shape, f"eğim penceresi {slope.shape} ≠ DEM {dem.shape}"
    pga = np.zeros_like(dem)
    with rasterio.open(pga_path) as r:
        reproject(rasterio.band(r, 1), pga, dst_transform=tr, dst_crs=crs,
                  resampling=Resampling.bilinear)

    # Piksel boyutu (km): enlem bandına göre doğu-batı kısalır
    lat = b.top - (np.arange(dem.shape[0]) + 0.5) * abs(tr.e)
    dy_km = abs(tr.e) * 111.32
    dx_km = (tr.a * 111.32 * np.cos(np.radians(lat)))[:, None]
    gy, gx = np.gradient(pga)
    pga_grad = np.hypot(gx / dx_km, gy / dy_km).astype(np.float32)

    for a in (dem, slope, flow, pga_grad):
        np.nan_to_num(a, copy=False)
    log_flow = np.log10(np.maximum(flow, 1e-3)).astype(np.float32)
    return {"dem": dem, "slope": slope, "log_flow": log_flow, "pga_grad": pga_grad,
            "transform": tr}


def extract_patches(grids: dict, lon, lat, size: int = 11) -> np.ndarray:
    """(N, 4, k, k) float32 patch dizisi. Noktalar ızgara içinde olmalı."""
    assert size % 2 == 1
    h = size // 2
    tr = grids["transform"]
    lon, lat = np.asarray(lon, float), np.asarray(lat, float)
    col = np.floor((lon - tr.c) / tr.a).astype(int)
    row = np.floor((lat - tr.f) / tr.e).astype(int)
    H, W = grids["dem"].shape
    # Izgaranın tam sağ/alt sınırındaki noktalar son piksele düşer
    col, row = np.minimum(col, W - 1), np.minimum(row, H - 1)
    if not ((row >= 0) & (col >= 0)).all():
        raise ValueError("bazı noktalar patch ızgarasının dışında")
    off = np.arange(-h, h + 1)
    R = row[:, None, None] + h + off[None, :, None]
    C = col[:, None, None] + h + off[None, None, :]

    out = np.empty((len(lon), len(CHANNELS), size, size), np.float32)
    for k, name in enumerate(("dem", "slope", "log_flow", "pga_grad")):
        out[:, k] = np.pad(grids[name], h, mode="edge")[R, C]
    out[:, 0] = (out[:, 0] - out[:, 0, h, h][:, None, None]) / 100.0
    out[:, 1] /= 45.0
    return out


def load_or_build_patches(df, cache: Path, raster_paths: dict, size: int = 11) -> np.ndarray:
    """Önbellekli patch üretimi; önbellek koordinatları df ile eşleşmezse yeniden üretir."""
    lon, lat = df["lon"].to_numpy(float), df["lat"].to_numpy(float)
    if cache.exists():
        z = np.load(cache)
        if z["patches"].shape[-1] == size and np.array_equal(z["lon"], lon) and np.array_equal(z["lat"], lat):
            return z["patches"].astype(np.float32)
    P = extract_patches(load_grids(**raster_paths), lon, lat, size)
    np.savez_compressed(cache, patches=P.astype(np.float16), lon=lon, lat=lat)
    return P
