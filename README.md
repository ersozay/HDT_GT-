# Heyelan Dijital İkizi — Kahramanmaraş 6 Şubat 2023

Aykut Ersöz · Gebze Teknik Üniversitesi

Yazılım geliştirme katkısı: Zeynep Ersöz (Trakya Üniversitesi)

Bu proje, depremle tetiklenen heyelanlar için fizik kısıtlı hibrit bir dijital ikiz kurar ve şu soruyu yanıtlar: **bir yamaç, hangi yer ivmesinde (PGA) ve hangi zemin nemi koşulunda kaymaya başlar?** Bileşenleri:
- **Mohr-Coulomb + Newmark:** analitik formül ve gerçek AFAD ivme kayıtlarıyla zaman-tanım alanında çözüm
- **FEM:** Kayma Dayanımı Azaltma (SSR) yöntemi
- **PINN:** üç fizik yolu kısıtına sahip sinir ağı (PGA, eğim, doygunluk)
- **Envanter:** Kocaman ve ark. (2025), 2.596 heyelan

## Ana sonuçlar (mekânsal blok çapraz doğrulama)

| | Değer |
|---|---|
| ROC-AUC (PINN v2 + açık katmanlar) | **0,965 ± 0,013**; dik arazide 0,906 (havuzlanmış OOF 0,963, %95 blok-bootstrap GA 0,951–0,972) |
| İstatistiksel karşılaştırma | Katmansız tüm modellerden ve saf Newmark'tan anlamlı olarak iyi (p_Holm ≤ 0,015); katmanlı modellerle AUC farkı anlamlı değil — fark fiziksel tutarlılıkta |
| Fiziksel tutarlılık ihlali | **%0–0,1** (kısıtsız RF / GBM: %18–73) |
| Kalibrasyon (ECE) | 0,069 (lojistik regresyon 0,013); olasılıklar örneklem tasarımına göre, göreli okunmalı |
| Heyelan lehine başlangıç eşiği (LR = 1) | **≈ 0,08 g** (varyantlar arası 0,04–0,09 g); envanterden ampirik değer 0,085 g |
| Envanter uydu doğrulaması (Sentinel-2, 200 poligon) | Kullanılabilir poligonların %66'sında bağımsız heyelan izi; arka planda olası kaçmış heyelan %7,2 (yöntem taban değeri ≈%10) |
| Kritik PGA (P = 0,5, en dik %5 yamaç) | 0,59 g (model aralığı 0,50–0,68 g); örnekleme tasarımına ve etiket kirliliğine duyarlı (0,37–0,72 g), aralık olarak raporlanmalı |
| Yağış etkisi (6 Şubat 2023 zemin nemi) | Newmark AUC 0,64 → 0,72; tam doygunlukta Kritik PGA 0,59 → 0,38 g |
| Litoloji proxy'si çıkarıldığında | AUC 0,967 — kaba litoloji sonuçları belirlemiyor |

Ayrıntılar: [docs/V2_SONUCLAR.md](docs/V2_SONUCLAR.md) · Yayın hazırlığı ve lisanslar: [docs/YAYIN_HAZIRLIK.md](docs/YAYIN_HAZIRLIK.md) · Teknik rapor: `Heyelan_Dijital_Twin_Rapor.docx`

## Çalıştırma

```bash
pip install -r requirements.txt
./run_pipeline.sh          # tüm analiz (veri → model → istatistik → Kritik PGA → simülasyon → rapor)
python3 -m pytest tests -q
./run_app.sh               # web uygulaması: http://localhost:5173
```

`data/` git dışındadır (büyük rasterlar). Kaynaklar ve indirme yolları
[docs/YAYIN_HAZIRLIK.md](docs/YAYIN_HAZIRLIK.md) içinde; ShakeMap PGA için `scripts/00_fetch_real_data.py`,
öznitelik matrisini yeniden üretmek için `./run_pipeline.sh --prepare`.

Uygulamanın sayfaları:
- **Tahmin:** zemin doygunluğu kaydırıcısıyla nokta tahmini
- **Kritik PGA:** kuru, 6 Şubat 2023 ve bugünkü nem senaryoları
- **Harita:** envanter, faylar, 2023 kırılması, ivme istasyonları, ek katmanlar ve deprem boyunca kayma animasyonu
- **Sonuçlar:** 16 modelli karşılaştırma, güven aralıkları / anlamlılık / kalibrasyon ve tüm figürler

## Betikler

| # | Betik | Ne yapar |
|---|---|---|
| 01 | `prepare_data` | Envanterden örnek noktaları ve özniteliklerini üretir |
| 02 | `run_fem` | FEM-SSR pilot analizi |
| 03 | `train_pinn` | Nihai model, SHAP |
| 04/05 | Haritalar | Senaryo ve duyarlılık haritaları |
| 09 | `benchmark` | 16 model × 5 kat mekânsal CV |
| 10 | `critical_pga` | Belirsizlik, tasarım tablosu, ampirik doğrulama |
| 11 | `fetch_strong_motion` | AFAD ivme kayıtları (ESM) |
| 12 | `build_layers` | Açık kaynak katmanlar |
| 13 | `newmark_simulation` | Poligon bazında kayma simülasyonu |
| 14 | `sentinel_validation` | Sentinel-2 envanter doğrulaması (GEE yolu: `gee/ndvi_change.js`) |
| 15 | `frequency_ratio` | Frekans Oranı analizi |
| 16 | `label_noise` | Etiket kirliliği (PU) duyarlılığı |
| 17 | `rainfall_scenario` | Yağış senaryosu (ERA5-Land + boşluk suyu basıncı) |
| 18 | `statistical_evaluation` | Blok-bootstrap %95 GA, ΔAUC (Holm), DeLong, kat-eşli testler, kalibrasyon (ECE) |
| 22 | `spatial_physics_net` | SpatialPhysicsNet (11×11 patch CNN + MLP) ve L_Newmark / L_Topuk ablasyonu, 5 kat |
| 23 | `twin_scene` | Simülasyon sahnesi: PGA senaryosu, Dₙ(t), Sentinel-2 öncesi/sonrası → `outputs/twin_scene/` |

## Atıf

[CITATION.cff](CITATION.cff) dosyasına bakın. Kullanılan verilerin kaynakları ve lisansları [docs/YAYIN_HAZIRLIK.md](docs/YAYIN_HAZIRLIK.md) içinde listelenir.
