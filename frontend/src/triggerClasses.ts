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

export const CLASS_IDS = [1, 2, 3, 4] as const;
