"""
Script 25: 2.596 heyelan poligonunun deprem-tetikleme sınıflandırması

Mantık (Li ve ark. 2026, Sensors 26:421 — tetikleyici alanı + önceden tanımlı kararsızlık
eşiği): makalede tetikleyici yağış şiddetidir; burada en sağlam veri olan PGA'dır.
Kararsızlık eşiği yamacın kritik ivmesi Kᵧ (Mohr-Coulomb sonsuz şev), sonuç ölçüsü
Newmark kalıcı yer değiştirmesi Dₙ (gerçek AFAD kaydı, scripts/13).

Tetikleme sınıfı (herkesin okuyabileceği 4 düzey):
  1 Güçlü deprem tetiklemesi   Dₙ ≥ 10 cm
  2 Deprem tetiklemesi         PGA ≥ Kᵧ, Dₙ < 10 cm
  3 Eşiğe yakın                0.7 ≤ PGA/Kᵧ < 1
  4 Fizik eşiğinin altında     PGA/Kᵧ < 0.7  (deprem tek başına açıklamıyor)

Ek tanımlayıcılar: 2023 yüzey kırığına ve aktif faya uzaklık, alan, statik güvenlik
sayısı (FS), eğim, geometrik biçim (tahmini kayma tipi — envanterde tip alanı yoktur)
ve dijital ikizin (PINN v2) eğitimde görmediği kattaki tahmini (OOF).

Çıktılar: outputs/results/polygon_classes.csv, outputs/results/polygon_classes_summary.json
Kullanım: python3 scripts/25_polygon_classes.py
"""
import sys
import json
from pathlib import Path

import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).parent.parent))

from config import DATA_PROCESSED, OUTPUTS_DIR, PROJECT_ROOT, Z_REF_M
from src.data_engineering.regional_grid import INV_PATH
from src.data_engineering.real_dataset import sample_raster
from src.geomechanics.mohr_coulomb import StaticFS

RES = OUTPUTS_DIR / "results"
CLASSES = {1: "Güçlü deprem tetiklemesi", 2: "Deprem tetiklemesi",
           3: "Eşiğe yakın", 4: "Fizik eşiğinin altında"}


def trigger_class(dn_cm, pga, ky):
    ratio = pga / np.maximum(ky, 1e-3)
    return np.select([dn_cm >= 10, ratio >= 1, ratio >= 0.7], [1, 2, 3], 4), ratio


def shape_class(elong, slope, area_ha):
    """Geometriden tahmini kayma tipi (envanterde tip alanı yok)."""
    return np.select([elong >= 3.0, (slope >= 35) & (area_ha < 1.0)],
                     ["Uzun-dar (akma / moloz akması olası)", "Dik-küçük (düşme / devrilme olası)"],
                     "Geniş-kompakt (dairesel / düzlemsel kayma olası)")


def binned(x, edges, labels):
    return pd.cut(x, edges, labels=labels, right=False).astype(str)


def run():
    import geopandas as gpd
    inv = gpd.read_file(INV_PATH)
    inv = inv[inv.geom_type.isin(["Polygon", "MultiPolygon"])].reset_index(drop=True)
    inv["polygon_id"] = np.arange(len(inv))           # 01_prepare_data ile aynı sıra
    utm = inv.to_crs(32637)
    area_ha = utm.area.to_numpy() / 1e4
    rect = utm.geometry.minimum_rotated_rectangle()

    def lw(r):
        xs, ys = r.exterior.coords.xy
        e = np.hypot(np.diff(xs[:3]), np.diff(ys[:3]))
        return max(e) / max(min(e), 1e-6)
    elong = np.array([lw(r) for r in rect])
    cent = inv.geometry.representative_point()

    df = pd.read_parquet(DATA_PROCESSED / "feature_matrix.parquet")
    oof = pd.read_parquet(RES / "oof_pinn_v2_L.parquet")
    assert np.allclose(oof["lon"], df["lon"]) and np.allclose(oof["lat"], df["lat"]), "OOF sırası farklı"
    df["oof_p"] = oof["oof_p"].to_numpy()
    pos = df[df["label"] == 1]
    g = pos.groupby("polygon_id").agg(slope=("slope_deg", "median"), c=("cohesion_kpa", "median"),
                                      phi=("friction_deg", "median"), gam=("unit_weight", "median"),
                                      oof_p=("oof_p", "mean"), n_pts=("oof_p", "size"))
    g["fs"] = StaticFS(g["c"].to_numpy(), g["phi"].to_numpy(), g["gam"].to_numpy(), Z_REF_M,
                       g["slope"].to_numpy(), 0.0)

    nm = json.loads((RES / "newmark_th_polygons.json").read_text())
    ids = np.asarray(nm["polygon_ids"])
    get = lambda k: np.array([nm[k][str(i)] for i in ids])
    t = pd.DataFrame({"polygon_id": ids, "dn_cm": get("final_dn_cm"), "ky_g": get("ky_g"),
                      "pga_g": get("pga_g"), "event": get("event")}).set_index("polygon_id")

    out = pd.DataFrame({"polygon_id": inv["polygon_id"], "lon": cent.x.round(5), "lat": cent.y.round(5),
                        "area_ha": area_ha.round(3), "elongation": elong.round(2)}).set_index("polygon_id")
    out = out.join(g[["slope", "fs", "oof_p", "n_pts"]]).join(t)
    lay = DATA_PROCESSED / "layers"
    out["dist_rupture_km"] = sample_raster(lay / "dist_rupture_km.tif", out["lon"], out["lat"]).round(2)
    out["dist_fault_km"] = sample_raster(lay / "dist_fault_km.tif", out["lon"], out["lat"]).round(2)

    out["trigger_class"], out["pga_ky_ratio"] = trigger_class(out["dn_cm"], out["pga_g"], out["ky_g"])
    out["trigger_label"] = out["trigger_class"].map(CLASSES)
    out["shape_type"] = shape_class(out["elongation"], out["slope"], out["area_ha"])
    thr = json.loads((PROJECT_ROOT / "backend" / "metrics.json").read_text())["threshold"]
    out["twin_detected"] = out["oof_p"] >= thr
    out["pga_bin"] = binned(out["pga_g"], [0, .2, .4, .6, 9], ["<0,2 g", "0,2–0,4 g", "0,4–0,6 g", "≥0,6 g"])
    out["rupture_bin"] = binned(out["dist_rupture_km"], [0, 5, 15, 30, 999], ["<5 km", "5–15 km", "15–30 km", "≥30 km"])
    out["area_bin"] = binned(out["area_ha"], [0, .5, 5, 50, 1e9], ["<0,5 ha", "0,5–5 ha", "5–50 ha", "≥50 ha"])
    out["dn_bin"] = binned(out["dn_cm"], [0, 1, 10, 100, 1e9], ["<1 cm", "1–10 cm", "10–100 cm", "≥100 cm"])
    out["fs_bin"] = binned(out["fs"], [0, 1, 1.5, 2, 1e9], ["<1", "1–1,5", "1,5–2", "≥2"])
    for c, d in (("slope", 1), ("fs", 2), ("oof_p", 3), ("dn_cm", 2), ("ky_g", 3), ("pga_g", 3), ("pga_ky_ratio", 2)):
        out[c] = out[c].round(d)
    out = out.reset_index()
    assert len(out) == 2596 and out["trigger_class"].notna().all()
    out.to_csv(RES / "polygon_classes.csv", index=False)

    summ = {"n": len(out), "threshold_pinn": thr,
            "classes": {CLASSES[k]: {"n": int((out.trigger_class == k).sum()),
                                     "detected_pct": round(float(out[out.trigger_class == k].twin_detected.mean() * 100), 1)}
                        for k in CLASSES},
            "detected_pct_all": round(float(out.twin_detected.mean() * 100), 1),
            # aynı eşikte heyelan olmayan arka plan noktalarında yanlış alarm (OOF)
            "false_alarm_pct_background": round(float((df.loc[df.label == 0, "oof_p"] >= thr).mean() * 100), 1)}
    cv = json.loads((RES / "benchmark_summary.json").read_text())["models"]["pinn_v2_L"]["roc_auc"]
    summ["cv_roc_auc_mean"], summ["cv_roc_auc_std"] = cv["mean"], cv["std"]
    (RES / "polygon_classes_summary.json").write_text(json.dumps(summ, indent=2, ensure_ascii=False))
    print(json.dumps(summ, indent=2, ensure_ascii=False))

    # Dashboard dosyaları: {rows, meta} — meta bu betiğin kendi metnini taşır (sayılar kontrol edilebilsin)
    meta = [{"label": "25_polygon_classes.py", "value": Path(__file__).read_text(), "type": "code", "lang": "python"},
            {"label": "Girdiler", "value": "Kocaman ve ark. (2025) envanteri (KML), feature_matrix.parquet, "
                                           "oof_pinn_v2_L.parquet, newmark_th_polygons.json, layers/dist_*_km.tif"}]
    rows = json.loads(out.to_json(orient="records", force_ascii=False))
    (RES / "polygon_classes.json").write_text(json.dumps({"rows": rows, "meta": meta}, ensure_ascii=False))
    srows = [{"metric": k, "value": v} for k, v in summ.items() if not isinstance(v, dict)]
    (RES / "polygon_classes_model.json").write_text(json.dumps({"rows": srows, "meta": meta}, ensure_ascii=False))
    for c in ("pga_bin", "rupture_bin", "area_bin", "dn_bin", "fs_bin", "shape_type"):
        print(pd.crosstab(out[c], out["trigger_class"], margins=True).to_string(), "\n")


if __name__ == "__main__":
    run()
