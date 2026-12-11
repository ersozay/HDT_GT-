// Senaryo fiziği — src/geomechanics/newmark.py (Jibson 2007) ve scripts/25 sınıf kuralıyla aynı.

/** Jibson (2007) Dₙ (cm); PGA ≤ Kᵧ ise 0. newmark.py gibi 1000 cm ile kırpılır. */
export function dnJibson(ky: number, pga: number): number {
  if (!(pga > ky)) return 0;
  const r = Math.max(ky / pga, 1e-3);
  return Math.min(1000, 10 ** 0.215 * (1 - r) ** 2.341 * r ** -1.438);
}

/** scripts/25 trigger_class: 1 Dₙ≥10, 2 PGA≥Kᵧ, 3 0.7≤PGA/Kᵧ<1, 4 altı. */
export function triggerClass(dnCm: number, pga: number, ky: number): 1 | 2 | 3 | 4 {
  const ratio = pga / Math.max(ky, 1e-3);
  return dnCm >= 10 ? 1 : ratio >= 1 ? 2 : ratio >= 0.7 ? 3 : 4;
}

/** Joyner & Boore (1981) PGA (g); d = kaynağa uzaklık (km). */
export function pgaJoynerBoore(mw: number, dKm: number): number {
  const r = Math.sqrt(dKm * dKm + 7.3 * 7.3);
  return 10 ** (-1.02 + 0.249 * mw - Math.log10(r) - 0.00255 * r);
}

export function distanceKm(lon1: number, lat1: number, lon2: number, lat2: number): number {
  const k = Math.PI / 180;
  const a = Math.sin(((lat2 - lat1) * k) / 2) ** 2 + Math.cos(lat1 * k) * Math.cos(lat2 * k) * Math.sin(((lon2 - lon1) * k) / 2) ** 2;
  return 2 * 6371.0088 * Math.asin(Math.sqrt(a));
}

/** Mw senaryosunda belirli PGA'ya düşülen uzaklık (km), ikiye bölme. */
export function radiusForPga(mw: number, pga: number): number | null {
  if (pgaJoynerBoore(mw, 0) < pga) return null;
  let lo = 0, hi = 600;
  for (let i = 0; i < 40; i++) {
    const m = (lo + hi) / 2;
    pgaJoynerBoore(mw, m) > pga ? (lo = m) : (hi = m);
  }
  return lo;
}
