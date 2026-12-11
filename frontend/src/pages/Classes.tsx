import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip } from "recharts";
import { api, PolygonClasses, PolygonClassRow } from "../api/client";
import { Card, CardTitle } from "../components/Card";
import Spinner from "../components/Spinner";
import { useTheme } from "../theme";
import { TRIGGER_CLASSES, CLASS_IDS } from "../triggerClasses";

const BTN2 = "btn border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800";

// Kırılımlar: sıralar scripts/25 etiketleriyle aynı; faya uzaklık burada kutulanır
const BREAKDOWNS: { title: string; hint: string; get: (r: PolygonClassRow) => string; order: string[] }[] = [
  { title: "PGA (yer ivmesi)", hint: "USGS ShakeMap, iki depremin büyüğü", get: (r) => r.pga_bin, order: ["<0,2 g", "0,2–0,4 g", "0,4–0,6 g", "≥0,6 g"] },
  { title: "2023 yüzey kırığına uzaklık", hint: "Pazarcık + Elbistan kırılmaları", get: (r) => r.rupture_bin, order: ["<5 km", "5–15 km", "15–30 km", "≥30 km"] },
  {
    title: "Aktif faya uzaklık",
    hint: "GEM aktif fay veritabanı",
    get: (r) => (r.dist_fault_km < 2 ? "<2 km" : r.dist_fault_km < 5 ? "2–5 km" : r.dist_fault_km < 10 ? "5–10 km" : "≥10 km"),
    order: ["<2 km", "2–5 km", "5–10 km", "≥10 km"],
  },
  { title: "Heyelan alanı", hint: "Poligon alanı", get: (r) => r.area_bin, order: ["<0,5 ha", "0,5–5 ha", "5–50 ha", "≥50 ha"] },
  { title: "Kalıcı yer değiştirme (Dₙ)", hint: "AFAD kaydıyla zaman-tanım Newmark", get: (r) => r.dn_bin, order: ["<1 cm", "1–10 cm", "10–100 cm", "≥100 cm"] },
  { title: "Statik güvenlik sayısı (FS)", hint: "Depremsiz, kuru zemin", get: (r) => r.fs_bin, order: ["<1", "1–1,5", "1,5–2", "≥2"] },
];
const SHAPE_ORDER = [
  "Geniş-kompakt (dairesel / düzlemsel kayma olası)",
  "Uzun-dar (akma / moloz akması olası)",
  "Dik-küçük (düşme / devrilme olası)",
];

const pct = (a: number, b: number) => (b ? Math.round((100 * a) / b) : 0);
const fmt = (v: number | null | undefined, d = 2) => (v == null ? "–" : v.toLocaleString("tr-TR", { maximumFractionDigits: d }));

function crosstab(rows: PolygonClassRow[], get: (r: PolygonClassRow) => string, order: string[]) {
  const m = new Map(order.map((k) => [k, { bin: k, c1: 0, c2: 0, c3: 0, c4: 0 }]));
  for (const r of rows) {
    const b = m.get(get(r));
    if (b) b[`c${r.trigger_class}` as "c1"]++;
  }
  return [...m.values()];
}

function toCsv(rows: PolygonClassRow[]) {
  const cols: (keyof PolygonClassRow)[] = ["polygon_id", "lat", "lon", "area_ha", "slope", "fs", "pga_g", "ky_g", "pga_ky_ratio", "dn_cm",
    "dist_rupture_km", "dist_fault_km", "event", "trigger_class", "trigger_label", "shape_type", "oof_p", "twin_detected"];
  const cell = (v: unknown) => { const s = String(v ?? ""); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  return [cols.join(","), ...rows.map((r) => cols.map((c) => cell(r[c])).join(","))].join("\n");
}

export default function Classes() {
  const [data, setData] = useState<PolygonClasses | null>(null);
  const [err, setErr] = useState(false);
  const [query, setQuery] = useState("");
  const { theme } = useTheme();
  const dark = theme === "dark";
  const grid = dark ? "#1e293b" : "#e2e8f0";
  const axis = dark ? "#94a3b8" : "#64748b";

  useEffect(() => {
    api.polygonClasses().then(setData).catch(() => setErr(true));
  }, []);

  const counts = useMemo(() => {
    const c = { 1: 0, 2: 0, 3: 0, 4: 0 } as Record<1 | 2 | 3 | 4, number>;
    data?.rows.forEach((r) => c[r.trigger_class]++);
    return c;
  }, [data]);

  const selected = useMemo(() => {
    const id = Number(query);
    return query.trim() !== "" && Number.isInteger(id) ? data?.rows.find((r) => r.polygon_id === id) ?? null : null;
  }, [query, data]);

  if (err) return <Card><p className="text-sm text-rose-500">Sınıflandırma verisi yok. Önce <code>python3 scripts/25_polygon_classes.py</code> çalıştırın.</p></Card>;
  if (!data) return <Spinner label="Sınıflandırma yükleniyor…" />;

  const n = data.rows.length;
  const s = data.summary;
  const eq = counts[1] + counts[2];

  const download = () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob(["﻿" + toCsv(data.rows)], { type: "text/csv;charset=utf-8" }));
    a.download = "polygon_classes.csv";
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const tooltip = {
    contentStyle: { background: dark ? "#0f172a" : "#fff", border: `1px solid ${grid}`, borderRadius: 8, fontSize: 12 },
    labelStyle: { color: axis },
  };
  const bars = CLASS_IDS.map((k) => (
    <Bar key={k} dataKey={`c${k}`} name={TRIGGER_CLASSES[k].label} stackId="a" fill={TRIGGER_CLASSES[k].color} />
  ));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">Deprem tetikleme sınıflandırması</h1>
        <p className="mt-1 max-w-3xl text-sm text-slate-500 dark:text-slate-400">
          {n.toLocaleString("tr-TR")} heyelan poligonu, Li ve ark. (2026, <i>Sensors</i>) mantığıyla sınıflandırıldı: bir tetikleyici alan ve
          yamacın önceden tanımlı kararsızlık eşiği. Makalede tetikleyici yağış şiddetidir. Burada en sağlam veri olan <b>PGA</b> kullanıldı.
          Eşik yamacın kritik ivmesi Kᵧ'dir (Mohr-Coulomb). Sonuç ölçüsü Newmark kalıcı yer değiştirmesi Dₙ'dir.
        </p>
      </div>

      {/* Sınıf kartları */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {CLASS_IDS.map((k) => {
          const c = TRIGGER_CLASSES[k];
          return (
            <div key={k} className="card border-t-4 p-5" style={{ borderTopColor: c.color }}>
              <div className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">{k}. {c.label}</div>
              <div className="mt-2 flex items-baseline gap-2">
                <span className="text-3xl font-extrabold" style={{ color: c.color }}>{counts[k]}</span>
                <span className="text-sm font-semibold text-slate-400">%{pct(counts[k], n)}</span>
              </div>
              <div className="mt-1 text-xs font-medium text-slate-500 dark:text-slate-400">{c.rule}</div>
              <p className="mt-2 text-xs text-slate-600 dark:text-slate-300">{c.plain}</p>
              <p className="mt-2 text-[11px] text-slate-400">Dijital ikiz bunların %{fmt(s.classes[c.label]?.detected_pct, 1)}'ini yakaladı</p>
            </div>
          );
        })}
      </div>

      {/* Herkesin anlayacağı özet + model doğrulaması */}
      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardTitle>Bir cümleyle</CardTitle>
          <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-200">
            6 Şubat 2023 depremlerinin tetiklediği {n.toLocaleString("tr-TR")} heyelanın <b>{eq.toLocaleString("tr-TR")}</b> tanesi (%{pct(eq, n)})
            <b> yalnızca deprem sarsıntısıyla fiziksel olarak açıklanıyor</b>. <b>{counts[3]}</b> tanesi (%{pct(counts[3], n)}) eşiğin hemen altında
            kalıyor. Bunlarda küçük bir ek etki, örneğin zemin nemi, kaymayı başlatmaya yeter. <b>{counts[4]}</b> heyelanda (%{pct(counts[4], n)})
            sarsıntı tek başına yetmiyor. Bu poligonlar için litoloji, su, eski kayma yüzeyleri gibi <b>diğer parametrelere</b> bakılması gerekiyor.
            Bu grup, dijital ikizin depremin ötesindeki etkenleri de neden hesaba kattığını gösteriyor.
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Link to="/predictor" className="btn-primary">İstediğin PGA ile nokta / ID simüle et</Link>
            <Link to="/map" className={BTN2}>Haritada sınıfları gör</Link>
            <button onClick={download} className={BTN2}>CSV indir</button>
          </div>
        </Card>
        <Card>
          <CardTitle hint="Mekânsal blok çapraz doğrulama, eğitimde görülmeyen kat">Model çalışıyor mu?</CardTitle>
          <dl className="space-y-3 text-sm">
            <div className="flex justify-between"><dt className="text-slate-500">ROC-AUC (PINN v2)</dt><dd className="font-bold">{fmt(s.cv_roc_auc_mean, 3)} ± {fmt(s.cv_roc_auc_std, 3)}</dd></div>
            <div className="flex justify-between"><dt className="text-slate-500">Yakalanan heyelan</dt><dd className="font-bold text-emerald-600 dark:text-emerald-400">%{fmt(s.detected_pct_all, 1)}</dd></div>
            <div className="flex justify-between"><dt className="text-slate-500">Heyelansız alanda yanlış alarm</dt><dd className="font-bold text-rose-600 dark:text-rose-400">%{fmt(s.false_alarm_pct_background, 1)}</dd></div>
          </dl>
          <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
            Eşik P ≥ {fmt(s.threshold_pinn)}. Model heyelanların %{fmt(s.detected_pct_all, 0)}'ini bulurken heyelan olmayan alanların yalnızca
            %{fmt(s.false_alarm_pct_background, 0)}'ine alarm veriyor. AUC 0,5 yazı-tura, 1,0 kusursuz ayrım demek.
          </p>
        </Card>
      </div>

      {/* Kırılımlar */}
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {BREAKDOWNS.map((b) => (
          <Card key={b.title}>
            <CardTitle hint={b.hint}>{b.title}</CardTitle>
            <div className="h-56">
              <ResponsiveContainer>
                <BarChart data={crosstab(data.rows, b.get, b.order)} margin={{ top: 4, right: 4, bottom: 4, left: -16 }}>
                  <CartesianGrid stroke={grid} strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="bin" tick={{ fill: axis, fontSize: 11 }} />
                  <YAxis tick={{ fill: axis, fontSize: 11 }} />
                  <Tooltip {...tooltip} />
                  {bars}
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Card>
        ))}
        <Card className="md:col-span-2 xl:col-span-3">
          <CardTitle hint="Envanterde kayma tipi alanı yok; tip, poligon biçiminden (uzama, eğim, alan) tahmin edildi">Tahmini kayma tipi</CardTitle>
          <div className="h-44">
            <ResponsiveContainer>
              <BarChart layout="vertical" data={crosstab(data.rows, (r) => r.shape_type, SHAPE_ORDER)} margin={{ top: 4, right: 8, bottom: 4, left: 8 }}>
                <CartesianGrid stroke={grid} strokeDasharray="3 3" horizontal={false} />
                <XAxis type="number" tick={{ fill: axis, fontSize: 11 }} />
                <YAxis type="category" dataKey="bin" width={290} tick={{ fill: axis, fontSize: 11 }} />
                <Tooltip {...tooltip} />
                {bars}
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>

      {/* Lejant */}
      <div className="flex flex-wrap gap-4 text-xs text-slate-500 dark:text-slate-400">
        {CLASS_IDS.map((k) => (
          <span key={k} className="flex items-center gap-1.5">
            <span className="inline-block h-3 w-3 rounded-sm" style={{ background: TRIGGER_CLASSES[k].color }} />
            {TRIGGER_CLASSES[k].label} ({TRIGGER_CLASSES[k].rule})
          </span>
        ))}
      </div>

      {/* Poligon sorgusu */}
      <Card>
        <CardTitle hint="0–2595 arası envanter ID">Tek poligon</CardTitle>
        <label className="text-sm text-slate-600 dark:text-slate-300">
          Envanter ID{" "}
          <input
            type="number"
            min={0}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="1327"
            className="ml-2 w-32 rounded-lg border border-slate-300 bg-transparent px-2 py-1 dark:border-slate-700"
          />
        </label>
        {query && !selected && <p className="mt-3 text-sm text-slate-500">Bu ID envanterde yok.</p>}
        {selected && (
          <div className="mt-4">
            <span className="rounded-full px-3 py-1 text-xs font-semibold text-white" style={{ background: TRIGGER_CLASSES[selected.trigger_class].color }}>
              {selected.trigger_label}
            </span>
            <p className="mt-2 text-sm text-slate-700 dark:text-slate-200">
              PGA {fmt(selected.pga_g)} g, kritik ivme Kᵧ {fmt(selected.ky_g)} g, oran {fmt(selected.pga_ky_ratio)}.{" "}
              {TRIGGER_CLASSES[selected.trigger_class].plain}
            </p>
            <dl className="mt-3 grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
              {([
                ["Koordinat", `${fmt(selected.lat, 4)}, ${fmt(selected.lon, 4)}`],
                ["Alan", `${fmt(selected.area_ha, 2)} ha`],
                ["Eğim", `${fmt(selected.slope, 1)}°`],
                ["FS (statik)", fmt(selected.fs)],
                ["Dₙ", `${fmt(selected.dn_cm, 1)} cm`],
                ["Kırığa uzaklık", `${fmt(selected.dist_rupture_km, 1)} km`],
                ["Faya uzaklık", `${fmt(selected.dist_fault_km, 1)} km`],
                ["Baskın deprem", selected.event === "pazarcik" ? "Pazarcık" : "Elbistan"],
                ["Tahmini tip", selected.shape_type],
                ["Dijital ikiz P", fmt(selected.oof_p, 2)],
              ] as [string, string][]).map(([k, v]) => (
                <div key={k} className="rounded-lg border border-slate-200 px-2.5 py-1.5 dark:border-slate-800">
                  <dt className="text-[11px] font-medium text-slate-400">{k}</dt>
                  <dd className="font-semibold text-slate-700 dark:text-slate-200">{v}</dd>
                </div>
              ))}
            </dl>
          </div>
        )}
      </Card>
    </div>
  );
}
