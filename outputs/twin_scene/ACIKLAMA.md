# Kahramanmaraş Heyelan Dijital İkizi — video açıklaması

Dosya: `heyelan_ikizi.mp4` (46 saniye, 1600×900). Üretim: `python3 scripts/24_twin_video.py`.

## Video neyi gösteriyor?

Video, 6 Şubat 2023 depremlerinde en çok heyelanın olduğu 10 × 18 km'lik bölgeyi (37.74–37.86 °D, 37.76–37.92 °K; 208 haritalanmış heyelan) dört adımda anlatır.

**1. Uydu görüntüleri (0:05–0:17).** Avrupa Uzay Ajansı'nın açık erişimli Sentinel-2 uydusundan, depremden önce (Temmuz 2022) ve sonra (Ağustos 2023) çekilmiş gerçek renkli görüntüler yan yana gösterilir. Beyaz çizgiler, Kocaman ve ark. (2025) tarafından haritalanmış heyelanlardır. Yakın planda bölgenin en büyük tekil heyelanı (yaklaşık 64 hektar) görülür: depremden sonra yamaçta açık renkli, bitkisiz bir yara izi ortaya çıkmıştır.

**2. Fizik simülasyonu (0:17–0:29).** Pazarcık depreminin AFAD istasyonu 4408'de kaydedilen gerçek ivme kaydı, bölgedeki her 90 m'lik yamaç parçasına uygulanır. Her parça için "kayan blok" (Newmark) yöntemiyle depremin yamacı kaç santimetre kaydırdığı saniye saniye hesaplanır. 10 cm'yi aşan kayma heyelan sayılır.

Sonuç dürüstçe gösterilir: bu bölgede yalnız fizik formülü heyelanları ayırt edemiyor. Kayan alan heyelanlarda %1,0, diğer yerlerde %1,5. ROC-AUC 0,49, yani yazı-tura düzeyinde. Bunun nedeni zemin dayanımının (kohezyon, sürtünme açısı) kaba bir jeoloji haritasından tahmin edilmesidir. Haritanın solunda kayan dikey şerit o jeoloji haritasındaki bir birim sınırıdır.

**3. Yapay zekâ senaryosu (0:29–0:41).** Fizik kurallarıyla eğitilmiş sinir ağı (PINN v2) her noktanın heyelan olasılığını tahmin eder. Deprem sarsıntısı 6 Şubat'ın dörtte birinden iki katına kadar değiştirilir. Model fiziğe uyar: sarsıntı arttıkça olasılık hiçbir yerde azalmaz. Fizik formülünün aksine haritalanmış heyelanlara her senaryoda daha yüksek olasılık verir (6 Şubat sarsıntısında ortalama 0,70, diğer alanlarda 0,58; bölge içi ROC-AUC 0,74). Olasılıklar örneklem tasarımına bağlı olduğu için göreli okunmalıdır.

**4. Özet (0:41–0:46).** Tüm çalışma alanında (2.596 heyelan), coğrafi olarak ayrılmış test bölgelerinde PINN'in ROC-AUC değeri 0,966'dır. 11×11 komşuluk gören CNN modeli (SpatialPhysicsNet) ek kazanç sağlamamıştır (5 kat çapraz doğrulama: 0,964'e karşı 0,966). Mevcut model korunur.

## Veri kaynakları (hepsi açık)

Uydu görüntüleri için zorunlu atıf: *Contains modified Copernicus Sentinel data 2022, 2023.*

- Copernicus Sentinel-2 L2A, ESA (AWS Earth Search üzerinden), 10 m
- AFAD ivme kayıtları (ESM veritabanı)
- USGS ShakeMap (us6000jllz, us6000jlqa)
- Copernicus DEM, Macrostrat jeoloji haritası (litoloji proxy'si)
- Heyelan envanteri: Kocaman ve ark. (2025)

## Sınırlar

- Fizik simülasyonu en yakın istasyon kaydını yerel PGA'ya ölçekler ve tek yönlü rijit blok varsayar.
- Zemin parametreleri jeoloji birimi bazında sabittir. Bölgesel fizik sonucunun zayıflığı buradan gelir.
- Gösterilen pencere, envanterin en yoğun kümesidir ve tüm çalışma alanını temsil etmez.
