"""
Script 24: Dijital ikiz tanıtım videosu (MP4, ~45 s, Türkçe altyazılı)

Bölümler:
  1. Başlık — videonun ne gösterdiği
  2. Uydu: Sentinel-2 öncesi (Tem 2022) / sonrası (Ağu 2023), envanter poligonları;
     en büyük heyelanda 10 m yakın plan
  3. Deprem simülasyonu: Pazarcık AFAD kaydı + her 90 m pikselde Newmark kayması
  4. Senaryo: PGA ×0.25 → ×2, PINN v2 heyelan olasılığı
  5. Özet

Girdi: outputs/twin_scene/scene.json (scripts/23_twin_scene.py)
Çıktı: outputs/twin_scene/heyelan_ikizi.mp4 (+ zoom_pre.jpg, zoom_post.jpg)
Kullanım: python3 scripts/24_twin_video.py   (gerekli: pip install imageio-ffmpeg)
"""
import sys
import json
import base64
import importlib.util
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).parent.parent))

from config import OUTPUTS_DIR
from src.data_engineering.regional_grid import rasterize_inventory

OUT = OUTPUTS_DIR / "twin_scene"
FPS = 10
BG, FG, MUTED, ACCENT = "#0f1a19", "#e3efed", "#93aba7", "#5fb3ac"


def _load(name):
    spec = importlib.util.spec_from_file_location(name, Path(__file__).parent / f"{name}.py")
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m


def dec(b, dt):
    return np.frombuffer(base64.b64decode(b), dtype=dt)


def dn_cm(q):
    return np.maximum(10 ** (q.astype(float) / 255 * 4 - 1) - 0.1, 0)


def main():
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    from matplotlib.animation import FFMpegWriter
    from matplotlib.colors import LinearSegmentedColormap
    from PIL import Image
    import imageio_ffmpeg
    import geopandas as gpd
    from shapely.geometry import box
    from rasterio.transform import from_origin

    plt.rcParams.update({"font.family": "DejaVu Sans", "text.color": FG, "axes.labelcolor": MUTED,
                         "xtick.color": MUTED, "ytick.color": MUTED, "axes.edgecolor": "#2a3d3b",
                         "figure.facecolor": BG, "axes.facecolor": BG,
                         "animation.ffmpeg_path": imageio_ffmpeg.get_ffmpeg_exe()})

    S = json.loads((OUT / "scene.json").read_text())
    W, H = S["w"], S["h"]
    x0, y0, x1, y1 = S["bounds"]
    ext = [x0, x1, y0, y1]
    asp = 1 / np.cos(np.radians((y0 + y1) / 2))
    valid = dec(S["valid"], np.uint8).reshape(H, W).astype(bool)
    pre = np.asarray(Image.open(OUT / "s2_pre.jpg"))
    post = np.asarray(Image.open(OUT / "s2_post.jpg"))
    inv_mask = rasterize_inventory(from_origin(x0, y1, S["res_deg"], S["res_deg"]), W, H, all_touched=True).astype(bool)
    rings = [np.asarray(r) for r in S["inventory"]]

    # En büyük heyelan için 10 m yakın plan
    s23 = _load("23_twin_scene")
    inv = gpd.read_file(s23.INV_PATH)
    inv = inv[inv.geom_type.isin(["Polygon", "MultiPolygon"]) & inv.intersects(box(x0, y0, x1, y1))]
    # 100 ha üstü poligonlar birleşik heyelan kompleksi (pencere medyanı ~0.3 ha) → tek heyelan için atlanır
    areas = inv.geometry.to_crs(32637).area.to_numpy()
    ok = np.where(areas < 1e6)[0]
    big = inv.geometry.iloc[int(ok[np.argmax(areas[ok])])]
    big_area_ha = float(areas[ok].max() / 1e4)
    big_poly = big if hasattr(big, "exterior") else max(big.geoms, key=lambda g: g.area)
    cx, cy = big_poly.centroid.x, big_poly.centroid.y
    zb = (cx - 0.014, cy - 0.011, cx + 0.014, cy + 0.011)          # ~2.5 × 2.4 km
    zshape = (245, 250)                                            # ~10 m piksel
    for key, period in (("pre", "2022-07-01T00:00:00Z/2022-08-31T23:59:59Z"),
                        ("post", "2023-07-01T00:00:00Z/2023-08-31T23:59:59Z")):
        s23.satellite(period, zshape, OUT / f"zoom_{key}.jpg", bounds=zb)
    zpre = np.asarray(Image.open(OUT / "zoom_pre.jpg"))
    zpost = np.asarray(Image.open(OUT / "zoom_post.jpg"))
    zext = [zb[0], zb[2], zb[1], zb[3]]

    # Pazarcık kaydı (sahnede kullanılan istasyon)
    s13 = _load("13_newmark_simulation")
    A = S["anim"]["pazarcik"]
    _, _, comps, dt, _ = s13.load_records("pazarcik")[A["station"]]
    acc = max(comps, key=lambda c: np.abs(c).max())
    t_acc = np.arange(len(acc)) * dt
    times = np.asarray(A["times"])
    D = dn_cm(dec(A["frames"], np.uint8).reshape(len(times), H, W))
    share_inv = [float((d[inv_mask & valid] >= 10).mean() * 100) for d in D]
    share_bg = [float((d[~inv_mask & valid] >= 10).mean() * 100) for d in D]
    from sklearn.metrics import roc_auc_score
    yv = inv_mask[valid]
    auc_dn = float(roc_auc_score(yv, D[-1][valid]))
    auc_p = {k: float(roc_auc_score(yv, (dec(S[k][3], np.uint8).reshape(H, W) / 255)[valid]))
             for k in ("p_mlp", "p_spatial") if S[k]}

    p_mlp = [dec(b, np.uint8).reshape(H, W) / 255 for b in S["p_mlp"]]
    F = S["factors"]
    pga = dec(S["pga"], np.float32).reshape(H, W)
    p_inv = [float(p[inv_mask & valid].mean()) for p in p_mlp]
    p_bg = [float(p[~inv_mask & valid].mean()) for p in p_mlp]

    cm_dn = LinearSegmentedColormap.from_list("dn", ["#ffeda0", "#feb24c", "#e31a1c", "#54278f"])
    cm_p = LinearSegmentedColormap.from_list("p", [(1, 1, 0.8, 0), (0.99, 0.85, 0.46, .6),
                                                   (0.99, 0.55, 0.24, .8), (0.89, 0.1, 0.11, .9), (0.5, 0, 0.15, .95)])

    fig = plt.figure(figsize=(16, 9), dpi=100)
    writer = FFMpegWriter(fps=FPS, bitrate=6000, codec="libx264", extra_args=["-pix_fmt", "yuv420p"])
    out = OUT / "heyelan_ikizi.mp4"

    def caption(title, body, step):
        fig.text(0.03, 0.955, step, fontsize=12, color=ACCENT, weight="bold")
        fig.text(0.03, 0.905, title, fontsize=24, weight="bold")
        import textwrap
        body = "\n".join(textwrap.fill(par, 165) for par in body.split("\n"))
        fig.text(0.03, 0.02, body, fontsize=13, color=FG, linespacing=1.45)

    def outline(ax, lw=0.9):
        for r in rings:
            ax.plot(r[:, 0], r[:, 1], color="white", lw=lw, alpha=.9)

    def map_ax(rect):
        ax = fig.add_axes(rect)
        ax.set_xlim(x0, x1); ax.set_ylim(y0, y1); ax.set_aspect(asp); ax.tick_params(labelsize=8)
        return ax

    def hold(n_sec):
        for _ in range(int(n_sec * FPS)):
            writer.grab_frame(facecolor=BG)

    with writer.saving(fig, str(out), dpi=100):
        # 1 · Başlık
        fig.clf()
        fig.text(0.5, 0.64, "Kahramanmaraş Heyelan Dijital İkizi", ha="center", fontsize=40, weight="bold")
        fig.text(0.5, 0.55, "6 Şubat 2023 depremleri · 10 × 18 km'lik bir bölgede 208 heyelan",
                 ha="center", fontsize=20, color=MUTED)
        fig.text(0.5, 0.30, "Bu video şunu gösterir:\n"
                 "1) Uydudan görülen gerçek heyelanlar\n"
                 "2) Depremin yamaçları ne kadar kaydırdığı (fizik simülasyonu, gerçek AFAD kaydı)\n"
                 "3) Deprem daha zayıf ya da güçlü olsaydı ne olurdu (yapay zekâ modeli)",
                 ha="center", fontsize=17, linespacing=1.8)
        hold(5)

        # 2a · Uydu öncesi / sonrası
        fig.clf()
        caption("Uydudan görülen heyelanlar",
                "Copernicus Sentinel-2 açık uydu görüntüleri (ESA, 10 m). Beyaz çizgiler: deprem sonrası haritalanmış 208 heyelan "
                "(Kocaman ve ark. 2025).\nDepremden sonra yamaçlarda bitki örtüsü kayboluyor, açık renkli çıplak toprak ortaya çıkıyor.",
                "1 / 4 · UYDU")
        for k, (img, t) in enumerate(((pre, "Öncesi · Temmuz 2022"), (post, "Sonrası · Ağustos 2023"))):
            ax = map_ax([0.06 + k * 0.46, 0.15, 0.42, 0.70])
            ax.imshow(img, extent=ext); outline(ax, 0.6); ax.set_title(t, fontsize=15, color=FG)
            ax.set_xlim(x0, x1); ax.set_ylim(y0, y1)
        hold(6)

        # 2b · Yakın plan
        fig.clf()
        caption("Yakın plan: bu bölgenin en büyük heyelanı",
                f"Yaklaşık {big_area_ha:.0f} hektar. Aynı yamaç, aynı mevsim, bir yıl arayla. Sağda kesik çizgi heyelan sınırı: "
                "açık renkli yara izi,\ndepremle kayan toprak kütlesi.",
                "1 / 4 · UYDU")
        bx = np.asarray(big_poly.exterior.coords)
        for k, (img, t) in enumerate(((zpre, "Öncesi · Temmuz 2022"), (zpost, "Sonrası · Ağustos 2023"))):
            ax = fig.add_axes([0.06 + k * 0.46, 0.15, 0.42, 0.70])
            ax.imshow(img, extent=zext)
            if k == 1:
                ax.plot(bx[:, 0], bx[:, 1], color="white", lw=1.6, ls="--")
            ax.set_xlim(zb[0], zb[2]); ax.set_ylim(zb[1], zb[3])
            ax.set_title(t, fontsize=15, color=FG); ax.set_xticks([]); ax.set_yticks([])
            ax.set_aspect(1 / np.cos(np.radians(cy)))
        hold(6)

        # 3 · Deprem simülasyonu
        fig.clf()
        caption("Fizik simülasyonu: deprem sırasında yamaçlar ne kadar kaydı?",
                f"Pazarcık depreminin gerçek ivme kaydı (AFAD istasyonu {A['station']}) her 90 m'lik yamaç parçasına uygulandı "
                "(Newmark kayan blok yöntemi). Renk = kayma miktarı, 10 cm üstü heyelan sayılır.\n"
                "Sonuç: bu bölgede yalnız fizik formülü heyelanları ayırt edemiyor (kayan alan heyelanlarda da diğer yerlerde de ~%1). "
                "Neden: zemin dayanımı kaba jeoloji haritasından tahmin ediliyor; soldaki kayan şerit o haritadaki bir birim sınırı.",
                "2 / 4 · DEPREM")
        axm = map_ax([0.03, 0.18, 0.42, 0.68])
        axm.imshow(post, extent=ext)
        ov = axm.imshow(np.ma.masked_all((H, W)), extent=ext, cmap=cm_dn, vmin=0, vmax=3, interpolation="nearest")
        outline(axm, 0.5); axm.set_xlim(x0, x1); axm.set_ylim(y0, y1)
        cb = fig.colorbar(ov, ax=axm, fraction=0.04, pad=0.02, ticks=[0, 1, 2, 3])
        cb.ax.set_yticklabels(["1 cm", "10 cm", "1 m", "10 m"]); cb.set_label("kayma")
        clock = axm.text(0.03, 0.97, "", transform=axm.transAxes, fontsize=16, weight="bold", va="top",
                         bbox=dict(fc=BG, ec="none", alpha=.8))
        axa = fig.add_axes([0.53, 0.58, 0.43, 0.26])
        axa.plot(t_acc, acc, color=MUTED, lw=0.6)
        cur = axa.axvline(0, color=ACCENT, lw=2)
        axa.set_xlim(0, times[-1]); axa.set_ylabel("ivme (g)")
        axa.set_title("Yer ivmesi (gerçek kayıt)", fontsize=13, color=FG, loc="left")
        axs = fig.add_axes([0.53, 0.22, 0.43, 0.26])
        l1, = axs.plot([], [], color="#e31a1c", lw=2.5, label="Haritalanmış heyelanlarda")
        l2, = axs.plot([], [], color=MUTED, lw=2.5, label="Diğer alanlarda")
        axs.set_xlim(0, times[-1]); axs.set_ylim(0, max(max(share_inv), max(share_bg), 1) * 1.25)
        axs.set_xlabel("deprem başından itibaren saniye"); axs.set_ylabel("alanın %'si")
        axs.set_title("10 cm'den fazla kayan alan", fontsize=13, color=FG, loc="left")
        axs.legend(frameon=False, fontsize=11, loc="lower right")
        for i in range(len(times)):
            d = D[i]
            ov.set_data(np.ma.masked_where((d < 1) | ~valid, np.log10(np.maximum(d, 1))))
            clock.set_text(f"t = {times[i]:.0f} s")
            cur.set_xdata([times[i], times[i]])
            l1.set_data(times[:i + 1], share_inv[:i + 1]); l2.set_data(times[:i + 1], share_bg[:i + 1])
            writer.grab_frame(facecolor=BG)
        hold(4)

        # 4 · Senaryo
        fig.clf()
        caption("Yapay zekâ modeli: deprem farklı güçte olsaydı?",
                "Fizik kurallarıyla eğitilmiş sinir ağı (PINN) her noktanın heyelan olasılığını tahmin ediyor. Sarsıntı, 6 Şubat'ın "
                "dörtte birinden iki katına kadar değiştiriliyor.\nModel fiziğe uyuyor: sarsıntı arttıkça olasılık hiçbir yerde azalmıyor. "
                "Fizik formülünün aksine, haritalanmış heyelanlara (kırmızı) her senaryoda daha yüksek olasılık veriyor. Olasılıklar göreli okunmalı.",
                "3 / 4 · SENARYO")
        axm = map_ax([0.03, 0.15, 0.42, 0.70])
        axm.imshow(post, extent=ext)
        ov = axm.imshow(np.zeros((H, W)), extent=ext, cmap=cm_p, vmin=0, vmax=1, interpolation="nearest")
        outline(axm, 0.5); axm.set_xlim(x0, x1); axm.set_ylim(y0, y1)
        cb = fig.colorbar(ov, ax=axm, fraction=0.04, pad=0.02); cb.set_label("heyelan olasılığı")
        tag = axm.text(0.03, 0.97, "", transform=axm.transAxes, fontsize=15, weight="bold", va="top",
                       bbox=dict(fc=BG, ec="none", alpha=.8))
        axs = fig.add_axes([0.54, 0.17, 0.42, 0.66])
        axs.plot(F, p_inv, color="#e31a1c", lw=1, alpha=.25); axs.plot(F, p_bg, color=MUTED, lw=1, alpha=.25)
        m1, = axs.plot([], [], "o-", color="#e31a1c", lw=2.5, label="Haritalanmış heyelanlar (ortalama)")
        m2, = axs.plot([], [], "o-", color=MUTED, lw=2.5, label="Diğer alanlar (ortalama)")
        axs.axvline(1.0, color=ACCENT, ls="--", lw=1); axs.text(1.03, 0.04, "6 Şubat 2023", color=ACCENT, fontsize=11)
        axs.set_xlim(0.15, 2.1); axs.set_ylim(0, 1); axs.set_xlabel("sarsıntı ölçeği (6 Şubat = 1)")
        axs.set_ylabel("ortalama heyelan olasılığı"); axs.legend(frameon=False, fontsize=11, loc="upper left")
        for k, f in enumerate(F):
            ov.set_data(np.ma.masked_where(~valid, p_mlp[k]))
            tag.set_text(f"sarsıntı × {f} · ort. PGA {pga[valid].mean() * f:.2f} g")
            m1.set_data(F[:k + 1], p_inv[:k + 1]); m2.set_data(F[:k + 1], p_bg[:k + 1])
            hold(1.4)
        hold(2)

        # 5 · Özet
        fig.clf()
        fig.text(0.5, 0.86, "Özet", ha="center", fontsize=34, weight="bold")
        lines = [
            "• Uydu görüntüleri bölgedeki 208 heyelanın izini depremden sonra açıkça gösteriyor.",
            f"• Yalnız fizik (Newmark) bu bölgede heyelanları ayırt edemiyor: ROC-AUC {auc_dn:.2f} (0,5 = yazı-tura).".replace(".", ",", 1),
            f"• Fizik kurallı yapay zekâ (PINN) aynı bölgede: ROC-AUC {auc_p['p_mlp']:.2f}.".replace(".", ",", 1),
            "• Tüm çalışma alanında (2.596 heyelan) PINN: ROC-AUC 0,966 (coğrafi olarak ayrılmış test bölgeleri).",
            "• Komşuluğu gören CNN modeli ek kazanç sağlamadı; mevcut model korunuyor.",
            "• Veri: Sentinel-2 (ESA), AFAD ivme kayıtları, USGS ShakeMap, Copernicus DEM. Hepsi açık veri.",
        ]
        for k, l in enumerate(lines):
            fig.text(0.10, 0.70 - k * 0.095, l, fontsize=18)
        hold(7)

    print(f"Yazıldı: {out} ({out.stat().st_size / 1e6:.1f} MB)")
    print(json.dumps({"auc_dn": auc_dn, "auc_p": auc_p, "share_inv_end": share_inv[-1], "share_bg_end": share_bg[-1],
                      "p_inv": p_inv, "p_bg": p_bg, "big_area_ha": big_area_ha}, indent=1))


if __name__ == "__main__":
    main()
