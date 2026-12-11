# Tez görselleri — dizin

`python3 scripts/21_thesis_figures.py` ile üretilir; elle düzenlemeyin. Kaynak: `outputs/figures/`.

## 00_genel — Genel bakış

| Şekil | Dosya | Başlık | Üreten |
|---|---|---|---|
| 0.1 | [0_1_yontem_akisi.png](00_genel/0_1_yontem_akisi.png) | Hibrit dijital ikiz yöntem akışı | `21_thesis_figures` |

## 01_veri_envanter — Veri ve envanter doğrulaması

| Şekil | Dosya | Başlık | Üreten |
|---|---|---|---|
| 1.1 | [1_1_frequency_ratio.png](01_veri_envanter/1_1_frequency_ratio.png) | Frekans Oranı analizi (eğim, PGA sınıfları) | `15_frequency_ratio` |
| 1.2 | [1_2_sentinel_change_dist.png](01_veri_envanter/1_2_sentinel_change_dist.png) | Sentinel-2 NDVI değişimi: poligon vs arka plan | `14_sentinel_validation` |
| 1.3 | [1_3_fem_xcheck_dem_profiles.png](01_veri_envanter/1_3_fem_xcheck_dem_profiles.png) | Pilot heyelanların Copernicus GLO-30 kesitleri | `20_fem_crosscheck` |

## 02_fizik_modelleri — Mohr-Coulomb, Newmark ve ivme kayıtları

| Şekil | Dosya | Başlık | Üreten |
|---|---|---|---|
| 2.1 | [2_1_pga_fs_curve_ID1327.png](02_fizik_modelleri/2_1_pga_fs_curve_ID1327.png) | ID 1327 FS – k_h eğrisi | `02_run_fem` |
| 2.2 | [2_2_pga_fs_curve_ID1353.png](02_fizik_modelleri/2_2_pga_fs_curve_ID1353.png) | ID 1353 FS – k_h eğrisi | `02_run_fem` |
| 2.3 | [2_3_newmark_arias_models.png](02_fizik_modelleri/2_3_newmark_arias_models.png) | Newmark Dₙ: Jibson / Ambraseys / Arias modelleri | `06_newmark_models` |
| 2.4 | [2_4_newmark_th_pilots.png](02_fizik_modelleri/2_4_newmark_th_pilots.png) | Pilotlarda AFAD kayıtlarıyla zaman-tanım kayması | `13_newmark_simulation` |
| 2.5 | [2_5_newmark_th_validation.png](02_fizik_modelleri/2_5_newmark_th_validation.png) | Zaman-tanım Newmark doğrulaması | `13_newmark_simulation` |
| 2.6 | [2_6_wenchuan_validation.png](02_fizik_modelleri/2_6_wenchuan_validation.png) | Wenchuan 2008 fizik-transferi | `07_wenchuan_validation` |

## 03_fem — Sonlu elemanlar (SSR) ve bağımsız doğrulama

| Şekil | Dosya | Başlık | Üreten |
|---|---|---|---|
| 3.1 | [3_1_fem_1327_displacement.png](03_fem/3_1_fem_1327_displacement.png) | ID 1327 göçme mekanizması (kendi SSR) | `02_run_fem` |
| 3.2 | [3_2_fem_1327_plastic_strain.png](03_fem/3_2_fem_1327_plastic_strain.png) | ID 1327 plastik kayma gerinmesi | `02_run_fem` |
| 3.3 | [3_3_fem_1327_von_mises.png](03_fem/3_3_fem_1327_von_mises.png) | ID 1327 von Mises gerilmesi | `02_run_fem` |
| 3.4 | [3_4_fem_1353_displacement.png](03_fem/3_4_fem_1353_displacement.png) | ID 1353 göçme mekanizması (kendi SSR) | `02_run_fem` |
| 3.5 | [3_5_fem_1353_plastic_strain.png](03_fem/3_5_fem_1353_plastic_strain.png) | ID 1353 plastik kayma gerinmesi | `02_run_fem` |
| 3.6 | [3_6_fem_1353_von_mises.png](03_fem/3_6_fem_1353_von_mises.png) | ID 1353 von Mises gerilmesi | `02_run_fem` |
| 3.7 | [3_7_fem_xcheck_fs_comparison.png](03_fem/3_7_fem_xcheck_fs_comparison.png) | Statik FS: kendi SSR vs Kratos vs Bishop vs sonsuz şev | `20_fem_crosscheck` |
| 3.8 | [3_8_fem_xcheck_gl_mechanism.png](03_fem/3_8_fem_xcheck_gl_mechanism.png) | Griffiths & Lane Örnek 1 — Kratos mekanizması | `20_fem_crosscheck` |
| 3.9 | [3_9_fem_xcheck_1327_mechanism.png](03_fem/3_9_fem_xcheck_1327_mechanism.png) | ID 1327 — Kratos mekanizması (idealize) | `20_fem_crosscheck` |
| 3.10 | [3_10_fem_xcheck_1353_mechanism.png](03_fem/3_10_fem_xcheck_1353_mechanism.png) | ID 1353 — Kratos mekanizması (idealize) | `20_fem_crosscheck` |
| 3.11 | [3_11_fem_xcheck_msf_curves.png](03_fem/3_11_fem_xcheck_msf_curves.png) | ΣMsf – yer değiştirme eğrileri (PLAXIS Safety karşılığı) | `20_fem_crosscheck` |
| 3.12 | [3_12_fem_xcheck_fs_kh.png](03_fem/3_12_fem_xcheck_fs_kh.png) | Psödo-statik FS(k_h) ve K_y: SSR vs Kratos | `20_fem_crosscheck` |
| 3.13 | [3_13_fem_xcheck_1327_dem_mechanism.png](03_fem/3_13_fem_xcheck_1327_dem_mechanism.png) | ID 1327 — gerçek topoğrafyada Kratos mekanizması | `20_fem_crosscheck` |
| 3.14 | [3_14_fem_xcheck_1353_dem_mechanism.png](03_fem/3_14_fem_xcheck_1353_dem_mechanism.png) | ID 1353 — gerçek topoğrafyada Kratos mekanizması | `20_fem_crosscheck` |

## 04_pinn_karsilastirma — PINN ve 16 modelli karşılaştırma

| Şekil | Dosya | Başlık | Üreten |
|---|---|---|---|
| 4.1 | [4_1_training_history.png](04_pinn_karsilastirma/4_1_training_history.png) | PINN eğitim geçmişi | `03_train_pinn` |
| 4.2 | [4_2_shap_summary.png](04_pinn_karsilastirma/4_2_shap_summary.png) | SHAP öznitelik önemi | `03_train_pinn` |
| 4.3 | [4_3_confusion_matrix.png](04_pinn_karsilastirma/4_3_confusion_matrix.png) | Karışıklık matrisi (test blokları) | `03_train_pinn` |
| 4.4 | [4_4_benchmark_auc.png](04_pinn_karsilastirma/4_4_benchmark_auc.png) | 16 model — mekânsal CV ROC-AUC | `09_benchmark` |
| 4.5 | [4_5_benchmark_consistency.png](04_pinn_karsilastirma/4_5_benchmark_consistency.png) | Fiziksel tutarlılık ihlali | `09_benchmark` |
| 4.6 | [4_6_benchmark_pga_response.png](04_pinn_karsilastirma/4_6_benchmark_pga_response.png) | PGA tepki eğrileri (monotonluk) | `09_benchmark` |

## 05_istatistik — Güven aralıkları ve kalibrasyon

| Şekil | Dosya | Başlık | Üreten |
|---|---|---|---|
| 5.1 | [5_1_auc_bootstrap_ci.png](05_istatistik/5_1_auc_bootstrap_ci.png) | Blok-bootstrap %95 GA | `18_statistical_evaluation` |
| 5.2 | [5_2_calibration_reliability.png](05_istatistik/5_2_calibration_reliability.png) | Kalibrasyon (güvenilirlik eğrisi) | `18_statistical_evaluation` |

## 06_kritik_pga — Kritik PGA

| Şekil | Dosya | Başlık | Üreten |
|---|---|---|---|
| 6.1 | [6_1_critical_pga_curve_real.png](06_kritik_pga/6_1_critical_pga_curve_real.png) | Kritik PGA eğrisi | `10_critical_pga` |
| 6.2 | [6_2_critical_pga_uncertainty.png](06_kritik_pga/6_2_critical_pga_uncertainty.png) | Kritik PGA belirsizliği | `10_critical_pga` |
| 6.3 | [6_3_critical_pga_design_table.png](06_kritik_pga/6_3_critical_pga_design_table.png) | Tasarım tablosu (eğim × litoloji) | `10_critical_pga` |
| 6.4 | [6_4_empirical_validation.png](06_kritik_pga/6_4_empirical_validation.png) | Ampirik doğrulama | `10_critical_pga` |

## 07_harita_senaryo — Haritalar ve yağış senaryosu

| Şekil | Dosya | Başlık | Üreten |
|---|---|---|---|
| 7.1 | [7_1_susceptibility_map_real.png](07_harita_senaryo/7_1_susceptibility_map_real.png) | Duyarlılık haritası | `05_susceptibility_map` |
| 7.2 | [7_2_dynamic_risk_maps.png](07_harita_senaryo/7_2_dynamic_risk_maps.png) | PGA senaryo haritaları | `04_generate_maps` |
| 7.3 | [7_3_risk_comparison_0.4g.png](07_harita_senaryo/7_3_risk_comparison_0.4g.png) | 0.4 g senaryosunda model karşılaştırması | `04_generate_maps` |
| 7.4 | [7_4_rainfall_maps.png](07_harita_senaryo/7_4_rainfall_maps.png) | Zemin nemi haritaları | `17_rainfall_scenario` |
| 7.5 | [7_5_rainfall_scenario_curves.png](07_harita_senaryo/7_5_rainfall_scenario_curves.png) | Yağış senaryosu Kritik PGA eğrileri | `17_rainfall_scenario` |
