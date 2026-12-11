import type { Lang } from "./i18n";

// Deprem-tetikleme sınıfları (scripts/25_polygon_classes.py ile aynı eşikler) — sayfa ve harita ortak kullanır.
export const TRIGGER_CLASSES: Record<1 | 2 | 3 | 4, { label: string; short: string; color: string; rule: string; plain: string }> = {
  1: {
    label: "Güçlü deprem tetiklemesi",
    short: "Güçlü",
    color: "#dc2626",
    rule: "Dₙ ≥ 10 cm",
    plain: "Deprem sarsıntısı yamacı 10 cm'den fazla kaydırıyor. Heyelanı tek başına açıklıyor.",
  },
  2: {
    label: "Deprem tetiklemesi",
    short: "Tetikleme",
    color: "#f97316",
    rule: "PGA ≥ Kᵧ, Dₙ < 10 cm",
    plain: "Sarsıntı yamacın dayanma eşiğini aşıyor ama hesaplanan kayma 10 cm'nin altında.",
  },
  3: {
    label: "Eşiğe yakın",
    short: "Eşikte",
    color: "#eab308",
    rule: "0,7 ≤ PGA/Kᵧ < 1",
    plain: "Sarsıntı eşiğe çok yaklaşıyor. Biraz su ya da zayıf zemin yamacı kaydırmaya yeter.",
  },
  4: {
    label: "Fizik eşiğinin altında",
    short: "Eşik altı",
    color: "#3b82f6",
    rule: "PGA/Kᵧ < 0,7",
    plain: "Deprem tek başına açıklamıyor. Litoloji, su, önceki hasar gibi diğer parametreler devrede.",
  },
};

export const TRIGGER_CLASSES_EN: typeof TRIGGER_CLASSES = {
  1: { ...TRIGGER_CLASSES[1], label: "Strong seismic trigger", short: "Strong",
       plain: "Shaking displaces the slope by more than 10 cm. The earthquake alone explains the landslide." },
  2: { ...TRIGGER_CLASSES[2], label: "Seismic trigger", short: "Triggered",
       plain: "Shaking exceeds the slope's resistance threshold, but the computed displacement is below 10 cm." },
  3: { ...TRIGGER_CLASSES[3], label: "Near threshold", short: "Near", rule: "0.7 ≤ PGA/Kᵧ < 1",
       plain: "Shaking comes very close to the threshold. A little water or weak ground is enough to move the slope." },
  4: { ...TRIGGER_CLASSES[4], label: "Below physical threshold", short: "Below", rule: "PGA/Kᵧ < 0.7",
       plain: "The earthquake alone does not explain it. Other factors are at play: lithology, water, prior damage." },
};

export const triggerClasses = (lang: Lang) => (lang === "en" ? TRIGGER_CLASSES_EN : TRIGGER_CLASSES);

export const CLASS_IDS = [1, 2, 3, 4] as const;
