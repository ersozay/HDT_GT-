# Savunmaya hazırlık: eksikler ve yol haritası

Son güncelleme: 24 Kasım 2026. Durum: ✅ tamam · 🟡 kısmen · ⬜ yapılmadı.
Aşama aşama özet [README.md](README.md) dosyasında, görsellerin dizini [gorseller/INDEX.md](gorseller/INDEX.md) dosyasında.

## A. Bilimsel içerik

| # | Konu | Durum | Not / yapılacak |
|---|---|---|---|
| A1 | Kendi FEM-SSR çözücüsü + literatür kıyası | ✅ | Griffiths & Lane Örnek 1, kohezyonsuz şev (`tests/test_fem.py`) |
| A2 | **Bağımsız FEM doğrulaması (PLAXIS/RS2 benzeri açık kaynak)** | ✅ | Kratos GeoMechanics (Deltares) c-φ indirgeme + Bishop LEM (pyslope), `scripts/20_fem_crosscheck.py` |
| A3 | Gerçek topoğrafik kesit (DEM) | 🟡 | GLO-30 kesitleri çıkarıldı (`scripts/19_pilot_profiles.py`); homojen zemin varsayımıyla Kratos'ta çözüldü. Sonraki adım **A4** |
| A4 | Katmanlı kesit: kolüvyon/ayrışmış zon (z = 5–8 m) + ana kaya | ⬜ | `kratos_ssr.run` tek malzeme destekliyor; ikinci `Material_2` alt-model parçası ve gmsh'te iç sınır eklenmeli. Gerçek profilde sığ heyelanı yakalamanın tek yolu bu |
| A5 | FEM'de yeraltı suyu (freatik hat) | ⬜ | Kratos'ta `Phreatic_Line` hazır; yağış senaryosuyla (§0.10, nem m = 0 → 1) FS ve K_y'nin değişimi gösterilebilir |
| A6 | Dinamik FEM (zaman-tanım, AFAD kaydı) | ⬜ (gelecek çalışma) | Kratos U-Pw dinamik + soğurucu sınır (`set_absorbing_boundary_parameters_process`) mevcut. Tez için zorunlu değil; "psödo-statik FEM + Newmark zaman-tanım bilinçli seçim" diye anlatılır |
| A7 | MTA 1:100 000 litoloji | ⬜ (dış bağımlılık) | Talep yazısı hazır; litoloji ablasyonu (AUC 0,967) bunu yayın engeli olmaktan çıkarıyor |
| A8 | Sentinel-2 tüm envanter (GEE) | 🟡 | 200 poligon yapıldı; tamamı için `gee/ndvi_change.js` (~10 dk) |
| A9 | İkinci deprem / transfer | ⬜ (gelecek çalışma) | Wenchuan yalnız fizik-transferi |

## B. Savunma materyali

| # | Konu | Durum | Not |
|---|---|---|---|
| B1 | Teknik rapor (`Heyelan_Dijital_Twin_Rapor.docx`) | 🟡 | `docs/build_report.py` FEM çapraz doğrulama figürlerini henüz içermiyor |
| B2 | **Tez metni (GTÜ Lisansüstü Eğitim Enstitüsü tez yazım kılavuzu formatında)** | ⬜ | Bölümler: Giriş · Literatür · Veri · Yöntem (fizik, FEM, PINN) · Bulgular · Tartışma · Sonuç. Rapor ve V2_SONUCLAR'dan derlenebilir |
| B3 | **Savunma sunumu (~20–25 slayt)** | ⬜ | Görseller `gorseller/` altında aşama sırasıyla hazır. Akış: problem → veri → fizik → FEM doğrulama → PINN → Kritik PGA → senaryo → sınırlar |
| B4 | Jüri soru-cevap listesi | 🟡 | `docs/YAYIN_HAZIRLIK.md` §4; FEM soruları aşağıda (C) |
| B5 | Canlı demo (web uygulaması) | ✅ | `./run_app.sh`; bağlantı sorununa karşı ekran kaydı alınmalı |
| B6 | Yöntem akış şeması | ✅ | `gorseller/00_genel/0_1_yontem_akisi.png` |

## C. FEM için olası jüri soruları

| Soru | Yanıt / kanıt |
|---|---|
| "Kendi yazdığınız FEM kodu doğru mu?" | Üç bağımsız yöntem aynı problemde: kendi SSR, Kratos c-φ (PLAXIS Safety fazının açık kaynak karşılığı), Bishop LEM. Sayılar: [README.md](README.md) §3 |
| "Neden PLAXIS kullanmadınız?" | Ticari lisans; tekrar üretilebilirlik için açık kaynak seçildi. Kratos GeoMechanics, PLAXIS ile aynı yöntemi (c-φ indirgeme, ΣMsf) uygulayan Deltares yazılımıdır |
| "Ağ bağımlılığı?" | Kratos, G&L: h = 2 / 1 / 0,5 m → FS 1,336 / 1,303 / 1,298 (yakınsıyor) |
| "Yöntemler neden birkaç % farklı?" | FEM mekanizmayı kendisi bulur, LEM daire varsayar; eleman tipi (6 düğümlü üçgen / 8 düğümlü dörtgen) ve çözüm algoritması (Newton / viskoplastik) farklı. Kodlar arası ±%5–10 literatürde tipiktir |
| "Kesit neden idealize?" | Gerçek GLO-30 kesiti de çözüldü; homojen proxy parametrelerle 470–605 m rölyefli yamaç statik olarak FS ≈ 1 sınırında. Sığ heyelan için katmanlı model (A4) gerekli; idealize kesit bu yüzden bilinçli seçim |
| "Deprem yükü?" | Psödo-statik k_h; K_y: FS(k_h) = 1. Zaman-tanım tepkisi Newmark ile AFAD kayıtlarında |

## D. Ortam ve yeniden üretim

```bash
./scripts/setup_fem_env.sh                          # .venv_fem: Kratos 10.4.4, gmsh, pyslope (+ macOS dylib düzeltmesi)
python3 scripts/19_pilot_profiles.py                # GLO-30 kesitleri (data/raw/dem30 gerekir)
.venv_fem/bin/python scripts/20_fem_crosscheck.py   # ~30–40 dk
.venv_fem/bin/python -m pytest tests/test_fem_kratos.py -q
python3 scripts/21_thesis_figures.py                # docs/tez/gorseller/ yeniden toplanır
```

GLO-30 paftası (41 MB, git dışı):
`curl -L -o data/raw/dem30/Copernicus_DSM_COG_10_N37_00_E037_00_DEM.tif https://copernicus-dem-30m.s3.amazonaws.com/Copernicus_DSM_COG_10_N37_00_E037_00_DEM/Copernicus_DSM_COG_10_N37_00_E037_00_DEM.tif`
