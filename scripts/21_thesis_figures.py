"""
Script 21: Tez/savunma görsellerini aşama aşama docs/tez/gorseller/ altına toplar.

outputs/figures/ tek düz klasördür; bu betik her figürü ait olduğu tez aşamasına
kopyalar, eksik olanları raporlar, yöntem akış şemasını çizer ve
docs/tez/gorseller/INDEX.md (şekil no, dosya, başlık) üretir.
Figürleri yeniden ürettikten sonra tekrar çalıştırın:  python3 scripts/21_thesis_figures.py
"""
import sys
import shutil
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent.parent))
from config import FIGURES_DIR, PROJECT_ROOT

OUT = PROJECT_ROOT / "docs" / "tez" / "gorseller"
INK, MUTED = "#0b0b0b", "#52514e"

# (aşama klasörü, başlık, [(dosya, şekil başlığı, üreten betik)])
STAGES = [
    ("00_genel", "Genel bakış", [
        ("yontem_akisi.png", "Hibrit dijital ikiz yöntem akışı", "21_thesis_figures"),
    ]),
    ("01_veri_envanter", "Veri ve envanter doğrulaması", [
        ("frequency_ratio.png", "Frekans Oranı analizi (eğim, PGA sınıfları)", "15_frequency_ratio"),
        ("sentinel_change_dist.png", "Sentinel-2 NDVI değişimi: poligon vs arka plan", "14_sentinel_validation"),
        ("fem_xcheck_dem_profiles.png", "Pilot heyelanların Copernicus GLO-30 kesitleri", "20_fem_crosscheck"),
    ]),
    ("02_fizik_modelleri", "Mohr-Coulomb, Newmark ve ivme kayıtları", [
        ("pga_fs_curve_ID1327.png", "ID 1327 FS – k_h eğrisi", "02_run_fem"),
        ("pga_fs_curve_ID1353.png", "ID 1353 FS – k_h eğrisi", "02_run_fem"),
        ("newmark_arias_models.png", "Newmark Dₙ: Jibson / Ambraseys / Arias modelleri", "06_newmark_models"),
        ("newmark_th_pilots.png", "Pilotlarda AFAD kayıtlarıyla zaman-tanım kayması", "13_newmark_simulation"),
        ("newmark_th_validation.png", "Zaman-tanım Newmark doğrulaması", "13_newmark_simulation"),
        ("wenchuan_validation.png", "Wenchuan 2008 fizik-transferi", "07_wenchuan_validation"),
    ]),
    ("03_fem", "Sonlu elemanlar (SSR) ve bağımsız doğrulama", [
        ("fem_1327_displacement.png", "ID 1327 göçme mekanizması (kendi SSR)", "02_run_fem"),
        ("fem_1327_plastic_strain.png", "ID 1327 plastik kayma gerinmesi", "02_run_fem"),
        ("fem_1327_von_mises.png", "ID 1327 von Mises gerilmesi", "02_run_fem"),
        ("fem_1353_displacement.png", "ID 1353 göçme mekanizması (kendi SSR)", "02_run_fem"),
        ("fem_1353_plastic_strain.png", "ID 1353 plastik kayma gerinmesi", "02_run_fem"),
        ("fem_1353_von_mises.png", "ID 1353 von Mises gerilmesi", "02_run_fem"),
        ("fem_xcheck_fs_comparison.png", "Statik FS: kendi SSR vs Kratos vs Bishop vs sonsuz şev", "20_fem_crosscheck"),
        ("fem_xcheck_gl_mechanism.png", "Griffiths & Lane Örnek 1 — Kratos mekanizması", "20_fem_crosscheck"),
        ("fem_xcheck_1327_mechanism.png", "ID 1327 — Kratos mekanizması (idealize)", "20_fem_crosscheck"),
        ("fem_xcheck_1353_mechanism.png", "ID 1353 — Kratos mekanizması (idealize)", "20_fem_crosscheck"),
        ("fem_xcheck_msf_curves.png", "ΣMsf – yer değiştirme eğrileri (PLAXIS Safety karşılığı)", "20_fem_crosscheck"),
        ("fem_xcheck_fs_kh.png", "Psödo-statik FS(k_h) ve K_y: SSR vs Kratos", "20_fem_crosscheck"),
        ("fem_xcheck_1327_dem_mechanism.png", "ID 1327 — gerçek topoğrafyada Kratos mekanizması", "20_fem_crosscheck"),
        ("fem_xcheck_1353_dem_mechanism.png", "ID 1353 — gerçek topoğrafyada Kratos mekanizması", "20_fem_crosscheck"),
    ]),
    ("04_pinn_karsilastirma", "PINN ve 16 modelli karşılaştırma", [
        ("training_history.png", "PINN eğitim geçmişi", "03_train_pinn"),
        ("shap_summary.png", "SHAP öznitelik önemi", "03_train_pinn"),
        ("confusion_matrix.png", "Karışıklık matrisi (test blokları)", "03_train_pinn"),
        ("benchmark_auc.png", "16 model — mekânsal CV ROC-AUC", "09_benchmark"),
        ("benchmark_consistency.png", "Fiziksel tutarlılık ihlali", "09_benchmark"),
        ("benchmark_pga_response.png", "PGA tepki eğrileri (monotonluk)", "09_benchmark"),
    ]),
    ("05_istatistik", "Güven aralıkları ve kalibrasyon", [
        ("auc_bootstrap_ci.png", "Blok-bootstrap %95 GA", "18_statistical_evaluation"),
        ("calibration_reliability.png", "Kalibrasyon (güvenilirlik eğrisi)", "18_statistical_evaluation"),
    ]),
    ("06_kritik_pga", "Kritik PGA", [
        ("critical_pga_curve_real.png", "Kritik PGA eğrisi", "10_critical_pga"),
        ("critical_pga_uncertainty.png", "Kritik PGA belirsizliği", "10_critical_pga"),
        ("critical_pga_design_table.png", "Tasarım tablosu (eğim × litoloji)", "10_critical_pga"),
        ("empirical_validation.png", "Ampirik doğrulama", "10_critical_pga"),
    ]),
    ("07_harita_senaryo", "Haritalar ve yağış senaryosu", [
        ("susceptibility_map_real.png", "Duyarlılık haritası", "05_susceptibility_map"),
        ("dynamic_risk_maps.png", "PGA senaryo haritaları", "04_generate_maps"),
        ("risk_comparison_0.4g.png", "0.4 g senaryosunda model karşılaştırması", "04_generate_maps"),
        ("rainfall_maps.png", "Zemin nemi haritaları", "17_rainfall_scenario"),
        ("rainfall_scenario_curves.png", "Yağış senaryosu Kritik PGA eğrileri", "17_rainfall_scenario"),
    ]),
]


def draw_flowchart(path: Path):
    import matplotlib; matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    from matplotlib.patches import FancyBboxPatch
    cols = [
        ("Veri", ["Envanter (2.596 poligon)", "ShakeMap PGA, AFAD kayıtları", "DEM, litoloji proxy, katmanlar",
                  "ERA5-Land zemin nemi"]),
        ("Fizik", ["Mohr-Coulomb sonsuz şev → K_y", "Newmark Dₙ (Jibson, zaman-tanım)",
                   "FEM-SSR (kendi) + Kratos + Bishop", "Boşluk suyu basıncı"]),
        ("Öğrenme", ["PINN (3 fizik yolu kısıtı)", "16 model, mekânsal blok CV", "SHAP, kalibrasyon",
                     "Etiket kirliliği duyarlılığı"]),
        ("Çıktı", ["Kritik PGA (+ nem)", "Duyarlılık / senaryo haritası", "Tasarım tablosu",
                   "Web uygulaması (dijital ikiz)"]),
    ]
    fig, ax = plt.subplots(figsize=(12, 5)); ax.set_xlim(0, 12); ax.set_ylim(0, 5.4); ax.axis("off")
    w, bh = 2.55, 0.72
    for i, (head, items) in enumerate(cols):
        x = 0.25 + i * 3.0
        ax.text(x + w / 2, 5.05, head, ha="center", fontsize=12, color=INK, weight="bold")
        for j, t in enumerate(items):
            y = 4.0 - j * 1.0
            ax.add_patch(FancyBboxPatch((x, y), w, bh, boxstyle="round,pad=0.02,rounding_size=0.08",
                                        fc="#f3f2ee" if i % 2 == 0 else "#e8f0fb", ec="#c9c8c2", lw=1))
            ax.text(x + w / 2, y + bh / 2, t, ha="center", va="center", fontsize=8.8, color=INK, wrap=True)
        if i < len(cols) - 1:
            ax.annotate("", xy=(x + 3.0 - 0.05, 2.85), xytext=(x + w + 0.05, 2.85),
                        arrowprops=dict(arrowstyle="-|>", color=MUTED, lw=1.5))
    ax.text(0.25, 0.15, "Kahramanmaraş 6 Şubat 2023 · fizik kısıtlı hibrit heyelan dijital ikizi",
            fontsize=9, color=MUTED)
    fig.tight_layout(); fig.savefig(path, dpi=170); plt.close(fig)


def main():
    if OUT.exists():
        shutil.rmtree(OUT)          # yalnız bu betiğin ürettiği klasör; kaynaklar outputs/figures'ta
    lines = ["# Tez görselleri — dizin", "",
             "`python3 scripts/21_thesis_figures.py` ile üretilir; elle düzenlemeyin. "
             "Kaynak: `outputs/figures/`.", ""]
    missing = []
    for si, (folder, title, figs) in enumerate(STAGES):
        d = OUT / folder; d.mkdir(parents=True, exist_ok=True)
        lines += [f"## {folder} — {title}", "", "| Şekil | Dosya | Başlık | Üreten |", "|---|---|---|---|"]
        for fi, (name, cap, script) in enumerate(figs, 1):
            num = f"{si}.{fi}"
            dst = d / f"{num.replace('.', '_')}_{name}"
            if name == "yontem_akisi.png":
                draw_flowchart(dst)
            elif (FIGURES_DIR / name).exists():
                shutil.copy2(FIGURES_DIR / name, dst)
            else:
                missing.append((name, script)); lines.append(f"| {num} | — | {cap} | **eksik:** `{script}` |")
                continue
            lines.append(f"| {num} | [{dst.name}]({folder}/{dst.name}) | {cap} | `{script}` |")
        lines.append("")
    (OUT / "INDEX.md").write_text("\n".join(lines))
    n = sum(len(f) for _, _, f in STAGES)
    print(f"{n - len(missing)}/{n} görsel → {OUT}")
    for name, script in missing:
        print(f"  eksik: {name}  (üret: scripts/{script}.py)")


if __name__ == "__main__":
    main()
