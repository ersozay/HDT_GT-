import { createContext, useContext, useEffect, useState, ReactNode } from "react";

// Dil seçimi: metinler yerinde çift olarak yazılır → t("Harita", "Map")
export type Lang = "tr" | "en";
type Ctx = {
  lang: Lang;
  setLang: (l: Lang) => void;
  t: (tr: string, en: string) => string;
  /** Backend'den Türkçe gelen sabit metin → EN (sözlükte yoksa olduğu gibi) */
  tb: (tr: string) => string;
};

const LangContext = createContext<Ctx>({ lang: "tr", setLang: () => {}, t: (tr) => tr, tb: (tr) => tr });

export function LangProvider({ children }: { children: ReactNode }) {
  const [lang, setLang] = useState<Lang>(() => (localStorage.getItem("lang") === "en" ? "en" : "tr"));

  useEffect(() => {
    document.documentElement.lang = lang;
    localStorage.setItem("lang", lang);
  }, [lang]);

  const t = (tr: string, en: string) => (lang === "en" ? en : tr);
  const tb = (tr: string) => (lang === "en" ? BACKEND_EN[tr] ?? tr : tr);
  return <LangContext.Provider value={{ lang, setLang, t, tb }}>{children}</LangContext.Provider>;
}

export const useLang = () => useContext(LangContext);

/** Sayı biçimi: TR'de virgül, EN'de nokta ondalık. */
export const numLocale = (lang: Lang) => (lang === "en" ? "en-US" : "tr-TR");

// Backend sabit metinleri Türkçe gelir (litoloji tablosu, sonuç JSON'ları); EN karşılıkları
const BACKEND_EN: Record<string, string> = {
  "Alüvyon (kuru)": "Alluvium (dry)", "Alüvyon (ıslak)": "Alluvium (wet)",
  "Kumtaşı (zayıf)": "Sandstone (weak)", "Kumtaşı (sağlam)": "Sandstone (strong)",
  "Kireçtaşı (orta)": "Limestone (medium)", "Kireçtaşı (masif)": "Limestone (massive)",
  "Marn": "Marl", "Kil taşı": "Claystone", "Kil (yüksek plastisiteli)": "Clay (high plasticity)",
  "Silttaşı": "Siltstone", "Yamaç molozu / kolüvyon": "Slope debris / colluvium",
  "Talus (kireçtaşı döküntüsü)": "Talus (limestone scree)", "Dolomit": "Dolomite",
  "Bazalt": "Basalt", "Andezit": "Andesite", "Granit (alterasyonlu)": "Granite (altered)",
  "Şist": "Schist", "Fillit": "Phyllite", "Serpantinit (ayrışmış)": "Serpentinite (weathered)",
  "Metabazalt / Ofiyolit": "Metabasalt / Ophiolite", "Tüf (volkanik)": "Tuff (volcanic)",
  "Riyolit": "Rhyolite", "Karstik çözünme dolgusu": "Karstic dissolution fill",
  "Kırıklı-çatlaklı kaya kütlesi": "Fractured rock mass", "Konglomera (sağlam)": "Conglomerate (strong)",
  "Konglomera (zayıf çimentolu)": "Conglomerate (weakly cemented)",
  "Karışık litoloji / Formasyonsuz": "Mixed lithology / unassigned",
  // scripts/25 shape_type
  "Geniş-kompakt (dairesel / düzlemsel kayma olası)": "Wide-compact (rotational / planar slide likely)",
  "Uzun-dar (akma / moloz akması olası)": "Long-narrow (flow / debris flow likely)",
  "Dik-küçük (düşme / devrilme olası)": "Steep-small (fall / topple likely)",
  // /api/results/summary · benchmark · statistics · critical-pga
  "Macrostrat API tabanlı jeolojik birim PROXY'si (resmi MTA haritası değil; ~5 km çözünürlük).": "Geological-unit PROXY from the Macrostrat API (not the official MTA map; ~5 km resolution).",
  "FEM-SSR (Griffiths & Lane 1999) elasto-viskoplastik çözücü projeye eklendi; pilot yamaçlar için FS ve K_y,FEM hesaplanır. 2B idealize kesit kullanılır (gerçek pilot topoğrafyası değil).": "An FEM-SSR (Griffiths & Lane 1999) elasto-viscoplastic solver was added; FS and K_y,FEM are computed for the pilot slopes. An idealised 2D section is used (not the real pilot topography).",
  "P = 0.5 eşiğiyle tanımlanan Kritik PGA negatif/pozitif örnekleme oranına duyarlıdır; değer ve belirsizlik aralığı birlikte raporlanır.": "Critical PGA defined at the P = 0.5 threshold is sensitive to the negative/positive sampling ratio; the value is reported together with its uncertainty range.",
  "Metrikler mekânsal blok (0.25°) ayrımıyla hesaplanır; v1'deki rastgele poligon ayrımı komşu poligon sızıntısı nedeniyle iyimserdi (AUC 0.963).": "Metrics use a spatial-block (0.25°) split; the random-polygon split in v1 was optimistic due to leakage between neighbouring polygons (AUC 0.963).",
  "Kahramanmaraş 6 Şubat 2023 (Mw7.8 + Mw7.5)": "Kahramanmaraş 6 February 2023 (Mw7.8 + Mw7.5)",
  "mekânsal blok (0.25°) 3'lü (train/val/test)": "spatial block (0.25°) 3-way (train/val/test)",
  "litoloji (one-hot toplam)": "lithology (one-hot total)",
  "Newmark (saf fizik)": "Newmark (pure physics)",
  "Lojistik regresyon": "Logistic regression",
  "GBM + monoton kısıt": "GBM + monotonic constraint",
  "MLP (fiziksiz)": "MLP (no physics)",
  "PINN v2 (önerilen)": "PINN v2 (proposed)",
  "PINN v2 – fizik girdisiz": "PINN v2 – no physics inputs",
  "Lojistik regresyon + katmanlar": "Logistic regression + layers",
  "Random Forest + katmanlar": "Random Forest + layers",
  "Gradient Boosting + katmanlar": "Gradient Boosting + layers",
  "GBM + monoton kısıt + katmanlar": "GBM + monotonic constraint + layers",
  "MLP (fiziksiz) + katmanlar": "MLP (no physics) + layers",
  "PINN v2 (önerilen) + katmanlar": "PINN v2 (proposed) + layers",
  "PINN v2 + katmanlar — litolojisiz (ablasyon)": "PINN v2 + layers — no lithology (ablation)",
  "Bootstrap p'nin çözünürlüğü 1/B = 0.001; Holm düzeltmesinden sonra en küçük değer 0.015 olur (gözlenen tüm çekilişlerde Δ > 0).": "Bootstrap p has a resolution of 1/B = 0.001; after Holm correction the smallest value is 0.015 (Δ > 0 in every observed draw).",
  "DeLong p-değerleri örnek bağımsızlığı varsayar; kümelenmiş heyelan verisinde iyimserdir.": "DeLong p-values assume independent samples; they are optimistic on clustered landslide data.",
  "Kat-eşli testlerde n = 5; Wilcoxon'un ulaşabileceği en küçük iki yönlü p 0.0625'tir.": "Fold-paired tests have n = 5; the smallest two-sided p Wilcoxon can reach is 0.0625.",
  "Havuzlanmış OOF AUC, kat ortalaması AUC'dan biraz farklı olabilir (katlar arası ölçek farkı).": "Pooled OOF AUC can differ slightly from the fold-mean AUC (scale differences between folds).",
  "ECE: 10 eşit genişlikli kutu; olasılıklar %28.6 pozitif oranlı örneklem tasarımına göredir.": "ECE: 10 equal-width bins; probabilities reflect a sampling design with 28.6% positives.",
  "En dik %5 hücrede (eğim ≥ 22.3°, n=7394) 6 modelin (nihai + 5 mekânsal-CV katı) ortalama P(heyelan) eğrisinin 0.5 düzeyini geçtiği PGA": "PGA at which the mean P(landslide) curve of 6 models (final + 5 spatial-CV folds) crosses 0.5 in the steepest 5% of cells (slope ≥ 22.3°, n=7394)",
  // /api/map/layers (service/layers.py RASTER_LAYERS) + arazi örtüsü lejantı
  "PGA — tepe yer ivmesi (2 olay zarfı)": "PGA — peak ground acceleration (2-event envelope)",
  "PGV — en büyük yer hızı (2 olay zarfı)": "PGV — peak ground velocity (2-event envelope)",
  "MMI — değiştirilmiş Mercalli şiddeti": "MMI — Modified Mercalli intensity",
  "Vs30 — zemin kayma dalgası hızı": "Vs30 — soil shear-wave velocity",
  "2023 kırılmasına uzaklık": "Distance to 2023 rupture",
  "Aktif faya uzaklık": "Distance to active fault",
  "Arazi pürüzlülük indeksi (TRI)": "Terrain ruggedness index (TRI)",
  "Yerel rölyef (≈1 km)": "Local relief (≈1 km)",
  "Topoğrafik ıslaklık indeksi (TWI)": "Topographic wetness index (TWI)",
  "Dereye uzaklık": "Distance to stream",
  "Kil oranı (15–30 cm)": "Clay content (15–30 cm)",
  "Arazi örtüsü (ESA WorldCover 2021)": "Land cover (ESA WorldCover 2021)",
  "Zemin doygunluğu — 6 Şubat 2023 sabahı": "Soil saturation — morning of 6 Feb 2023",
  "Depremden önceki 30 gün yağış": "Rainfall in the 30 days before the earthquake",
  "Ağaç": "Tree cover", "Çalılık": "Shrubland", "Çayır": "Grassland", "Tarım": "Cropland",
  "Yapılaşma": "Built-up", "Çıplak/seyrek": "Bare / sparse", "Kar-buz": "Snow / ice",
  "Su": "Water", "Sulak alan": "Wetland",
  // /api/results/validation
  "Fizik-Transfer Doğrulaması — 2008 Wenchuan (Mw 7.9)": "Physics-Transfer Validation — 2008 Wenchuan (Mw 7.9)",
  "Kahramanmaraş için kurulan Newmark rijit-blok fiziği (Jibson 2007 + Ambraseys & Menu 1988) Wenchuan temsili yamaç parametrelerine uygulandı. PINN yeniden eğitilmedi; bu bir fizik-transfer gösterimidir.":
    "The Newmark rigid-block physics built for Kahramanmaraş (Jibson 2007 + Ambraseys & Menu 1988) was applied to representative Wenchuan slope parameters. The PINN was not retrained; this is a physics-transfer demonstration.",
  "2008 Wenchuan (Çin) — Mw 7.9": "2008 Wenchuan (China) — Mw 7.9",
  "~197.000 (Xu ve ark. 2014; Dai ve ark. 2011)": "~197,000 (Xu et al. 2014; Dai et al. 2011)",
  "yakın-fayda ~1.0g (lokal >1g)": "near-fault ~1.0g (locally >1g)",
  "Yaygın koseismik heyelan; dik yamaç + yüksek PGA bölgelerinde yoğun.": "Widespread coseismic landslides; concentrated on steep slopes with high PGA.",
  "Dik / zayıf yamaç (aᵧ≈0.05g)": "Steep / weak slope (aᵧ≈0.05g)",
  "Orta yamaç (aᵧ≈0.15g)": "Moderate slope (aᵧ≈0.15g)",
  "Nazik / sağlam yamaç (aᵧ≈0.30g)": "Gentle / strong slope (aᵧ≈0.30g)",
  "Fizik-transfer gösterimidir; yerel saha kalibrasyonu / PINN yeniden eğitim DEĞİLDİR.": "This is a physics-transfer demonstration; it is NOT a local site calibration or PINN retraining.",
  "Yamaç sınıfları ve PGA aralıkları literatür-tabanlı temsili değerlerdir.": "Slope classes and PGA ranges are representative literature-based values.",
  "Karşılaştırma niteldir (tetiklenme eğilimi), nicel heyelan sayımı değildir.": "The comparison is qualitative (triggering tendency), not a quantitative landslide count.",
  "Newmark rijit-blok varsayar; ampirik regresyonların tahmin bandı vardır.": "Newmark assumes a rigid block; the empirical regressions carry a prediction band.",
};
export const lithoName = (name: string, lang: Lang) => (lang === "en" ? BACKEND_EN[name] ?? name : name);
