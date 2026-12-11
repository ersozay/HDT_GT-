import { useEffect, useMemo, useState } from "react";
import SaturationControl from "../components/SaturationControl";
import {
  ResponsiveContainer,
  ComposedChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ReferenceLine,
  ReferenceArea,
} from "recharts";
import { api, Lithology, CriticalResult, NewmarkCurves } from "../api/client";
import { Card, CardTitle } from "../components/Card";
import MetricCard from "../components/MetricCard";
import Spinner from "../components/Spinner";
import { useTheme } from "../theme";
import { useLang, lithoName } from "../i18n";

const DN_LIMIT_CM = 10; // Jibson 2007 — kayma göstergesi eşiği

/** dn_cm dizisinde 10 cm'i ilk aşan PGA'yı doğrusal ara-değerle bul. */
function newmarkCritical(pga: number[], dn: number[]): number | null {
  for (let i = 1; i < dn.length; i++) {
    if (dn[i] >= DN_LIMIT_CM) {
      const x0 = pga[i - 1], x1 = pga[i];
      const y0 = dn[i - 1], y1 = dn[i];
      if (y1 === y0) return x1;
      return +(x0 + ((DN_LIMIT_CM - y0) * (x1 - x0)) / (y1 - y0)).toFixed(2);
    }
  }
  return null;
}

export default function CriticalPGA() {
  const { theme } = useTheme();
  const { lang, t } = useLang();
  const en = lang === "en";
  const P_LBL = t("P(heyelan)", "P(landslide)");
  const dark = theme === "dark";
  const [litho, setLitho] = useState<Lithology[]>([]);
  const [slope, setSlope] = useState(35);
  const [elevation, setElevation] = useState(1200);
  const [lithoId, setLithoId] = useState(11);
  const [sat, setSat] = useState(0);
  const [res, setRes] = useState<CriticalResult | null>(null);
  const [nm, setNm] = useState<NewmarkCurves | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    api.lithology().then(setLitho).catch(() => {});
  }, []);

  useEffect(() => {
    setLoading(true);
    const timer = setTimeout(() => {
      Promise.all([
        api.criticalPga({ slope, elevation, aspect: 180, litho_id: lithoId, saturation: sat }),
        api.newmarkCurves({ slope, elevation, aspect: 180, litho_id: lithoId, saturation: sat }),
      ])
        .then(([c, n]) => {
          setRes(c);
          setNm(n);
        })
        .catch(() => {})
        .finally(() => setLoading(false));
    }, 250);
    return () => clearTimeout(timer);
  }, [slope, elevation, lithoId, sat]);

  // Ambraseys eğrisini PGA'ya göre ara-değerleyerek ML/Jibson gridine hizala
  const ambAt = useMemo(() => {
    if (!nm) return (_p: number) => NaN;
    const xs = nm.pga, ys = nm.dn_ambraseys_cm;
    return (p: number) => {
      if (p <= xs[0]) return ys[0];
      if (p >= xs[xs.length - 1]) return ys[ys.length - 1];
      for (let i = 1; i < xs.length; i++) {
        if (xs[i] >= p) {
          const f = (p - xs[i - 1]) / (xs[i] - xs[i - 1]);
          return ys[i - 1] + f * (ys[i] - ys[i - 1]);
        }
      }
      return ys[ys.length - 1];
    };
  }, [nm]);

  const data =
    res?.pga.map((p, i) => ({
      pga: p,
      prob: res.prob[i] * 100,
      dn: res.dn_cm[i],
      dnAmb: ambAt(p),
    })) ?? [];

  const newmarkCrit = useMemo(
    () => (res ? newmarkCritical(res.pga, res.dn_cm) : null),
    [res]
  );
  const ambraseysCrit = nm?.critical_pga_ambraseys ?? null;

  const grid = dark ? "#1e293b" : "#e2e8f0";
  const axis = dark ? "#94a3b8" : "#64748b";

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
          {t("Kritik PGA Analizi — ML vs Fizik", "Critical PGA Analysis — ML vs Physics")}
        </h1>
        <p className="mt-1 max-w-3xl text-sm text-slate-500 dark:text-slate-400">
          {en ? (
            <>For the selected slope, shows both the <strong className="text-brand-600 dark:text-brand-300">AI
            probability</strong> (P) and the <strong className="text-sky-600 dark:text-sky-300">Newmark
            rigid-block displacement</strong> (D<sub>n</sub>) as PGA increases. Two independent
            critical thresholds are compared: the ML decision threshold and the physical D<sub>n</sub> = 10 cm.</>
          ) : (
            <>Seçilen yamaç için PGA arttıkça hem <strong className="text-brand-600 dark:text-brand-300">yapay
            zekâ olasılığını</strong> (P) hem de <strong className="text-sky-600 dark:text-sky-300">Newmark
            rijit-blok yer değiştirmesini</strong> (D<sub>n</sub>) birlikte gösterir. İki
            bağımsız kritik eşik karşılaştırılır: ML karar eşiği ve fiziksel D<sub>n</sub> = 10 cm.</>
          )}
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Kontroller */}
        <Card className="lg:col-span-1">
          <CardTitle hint={t("Yamaç seçimi", "Slope selection")}>{t("Parametreler", "Parameters")}</CardTitle>
          <div className="space-y-5">
            <div>
              <div className="mb-1 flex justify-between text-sm">
                <span className="font-medium text-slate-600 dark:text-slate-300">{t("Eğim", "Slope")}</span>
                <span className="font-semibold tabular-nums text-slate-700 dark:text-slate-200">{slope}°</span>
              </div>
              <input type="range" className="input-range" min={0} max={70} step={1} value={slope} onChange={(e) => setSlope(Number(e.target.value))} />
            </div>
            <div>
              <div className="mb-1 flex justify-between text-sm">
                <span className="font-medium text-slate-600 dark:text-slate-300">{t("Yükseklik", "Elevation")}</span>
                <span className="font-semibold tabular-nums text-slate-700 dark:text-slate-200">{elevation} m</span>
              </div>
              <input type="range" className="input-range" min={0} max={3000} step={50} value={elevation} onChange={(e) => setElevation(Number(e.target.value))} />
            </div>
            <SaturationControl value={sat} onChange={setSat} />
            <div>
              <label className="mb-1 block text-sm font-medium text-slate-600 dark:text-slate-300">{t("Litoloji", "Lithology")}</label>
              <select
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 outline-none focus:border-brand-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                value={lithoId}
                onChange={(e) => setLithoId(Number(e.target.value))}
              >
                {litho.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.id} — {lithoName(l.description, lang)}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid gap-3 pt-2">
              <MetricCard
                label={t("Kritik PGA · ML", "Critical PGA · ML")}
                value={res?.critical_pga != null ? res.critical_pga.toFixed(2) : "—"}
                unit="g"
                accent="amber"
                sub={res?.critical_pga != null ? t("P, karar eşiğini aşar", "P exceeds the decision threshold") : t("Bu aralıkta eşik aşılmıyor", "Threshold not exceeded in this range")}
              />
              <MetricCard
                label={t("Kritik PGA · Newmark (Jibson)", "Critical PGA · Newmark (Jibson)")}
                value={newmarkCrit != null ? newmarkCrit.toFixed(2) : "—"}
                unit="g"
                accent="sky"
                sub={newmarkCrit != null ? t("Dₙ, 10 cm'i aşar", "Dₙ exceeds 10 cm") : t("Dₙ < 10 cm (kayma yok)", "Dₙ < 10 cm (no sliding)")}
              />
              <MetricCard
                label={t("Kritik PGA · Ambraseys (1988)", "Critical PGA · Ambraseys (1988)")}
                value={ambraseysCrit != null ? ambraseysCrit.toFixed(2) : "—"}
                unit="g"
                accent="violet"
                sub={ambraseysCrit != null ? t("Dₙ, 10 cm'i aşar", "Dₙ exceeds 10 cm") : t("Dₙ < 10 cm (kayma yok)", "Dₙ < 10 cm (no sliding)")}
              />
            </div>
          </div>
        </Card>

        {/* Grafik */}
        <Card className="lg:col-span-2">
          <div className="flex items-center justify-between">
            <CardTitle hint={t("P(heyelan) ve Newmark Dₙ vs PGA", "P(landslide) and Newmark Dₙ vs PGA")}>{t("İkili Eğri", "Dual Curve")}</CardTitle>
            {loading && <Spinner label={t("Hesaplanıyor…", "Computing…")} />}
          </div>
          <div className="h-[380px] w-full">
            <ResponsiveContainer>
              <ComposedChart data={data} margin={{ top: 8, right: 8, bottom: 12, left: -8 }}>
                <CartesianGrid stroke={grid} strokeDasharray="3 3" />
                <XAxis
                  dataKey="pga"
                  type="number"
                  domain={[0, "dataMax"]}
                  tickFormatter={(v) => v.toFixed(1)}
                  stroke={axis}
                  fontSize={12}
                  label={{ value: "PGA (g)", position: "insideBottom", offset: -4, fill: axis, fontSize: 12 }}
                />
                <YAxis
                  yAxisId="p"
                  domain={[0, 100]}
                  stroke="#2c807b"
                  fontSize={12}
                  tickFormatter={(v) => `${v}%`}
                />
                <YAxis
                  yAxisId="dn"
                  orientation="right"
                  domain={[0, 12]}
                  allowDataOverflow
                  stroke="#0284c7"
                  fontSize={12}
                  tickFormatter={(v) => `${v}cm`}
                />
                <Tooltip
                  contentStyle={{
                    background: dark ? "#0f172a" : "#fff",
                    border: `1px solid ${grid}`,
                    borderRadius: 12,
                    fontSize: 12,
                  }}
                  labelFormatter={(v) => `PGA: ${Number(v).toFixed(2)} g`}
                  formatter={(val: number, name) =>
                    name === P_LBL
                      ? [`${val.toFixed(1)}%`, P_LBL]
                      : [`${val.toFixed(2)} cm`, name]
                  }
                />
                <Legend wrapperStyle={{ fontSize: 12, paddingTop: 4 }} />

                {res && (
                  <ReferenceArea yAxisId="p" y1={res.threshold * 100} y2={100} fill="#dc2626" fillOpacity={0.05} />
                )}
                {res && (
                  <ReferenceLine
                    yAxisId="p"
                    y={res.threshold * 100}
                    stroke="#dc2626"
                    strokeDasharray="5 4"
                    label={{ value: `${t("ML eşik", "ML threshold")} ${(res.threshold * 100).toFixed(0)}%`, fill: "#dc2626", fontSize: 10, position: "insideTopLeft" }}
                  />
                )}
                <ReferenceLine
                  yAxisId="dn"
                  y={DN_LIMIT_CM}
                  stroke="#0284c7"
                  strokeDasharray="5 4"
                  label={{ value: "Dₙ = 10 cm", fill: "#0284c7", fontSize: 10, position: "insideBottomRight" }}
                />
                {res?.critical_pga != null && (
                  <ReferenceLine yAxisId="p" x={res.critical_pga} stroke="#f59e0b" strokeWidth={2}
                    label={{ value: `ML ${res.critical_pga.toFixed(2)}g`, fill: "#f59e0b", fontSize: 10, position: "top" }} />
                )}
                {newmarkCrit != null && (
                  <ReferenceLine yAxisId="p" x={newmarkCrit} stroke="#0284c7" strokeWidth={2}
                    label={{ value: `Jibson ${newmarkCrit.toFixed(2)}g`, fill: "#0284c7", fontSize: 10, position: "insideTopRight" }} />
                )}
                {ambraseysCrit != null && (
                  <ReferenceLine yAxisId="p" x={ambraseysCrit} stroke="#7c3aed" strokeWidth={2}
                    label={{ value: `Ambraseys ${ambraseysCrit.toFixed(2)}g`, fill: "#7c3aed", fontSize: 10, position: "bottom" }} />
                )}

                <Line yAxisId="p" name={P_LBL} type="monotone" dataKey="prob" stroke="#2c807b" strokeWidth={2.5} dot={false} activeDot={{ r: 5 }} />
                <Line yAxisId="dn" name="Dₙ · Jibson 2007" type="monotone" dataKey="dn" stroke="#0284c7" strokeWidth={2.5} strokeDasharray="6 3" dot={false} activeDot={{ r: 5 }} />
                <Line yAxisId="dn" name="Dₙ · Ambraseys 1988" type="monotone" dataKey="dnAmb" stroke="#7c3aed" strokeWidth={2.5} strokeDasharray="2 3" dot={false} activeDot={{ r: 5 }} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
          <p className="mt-3 rounded-lg bg-slate-50 px-3 py-2 text-xs leading-relaxed text-slate-500 dark:bg-slate-800/50 dark:text-slate-400">
            {en ? (
              <><strong className="text-slate-600 dark:text-slate-300">Interpretation:</strong> The ML model
              usually flags risk at a lower PGA; the pure rigid-block Newmark model triggers
              later (more conservatively). Two empirical Newmark relations
              —<span className="text-sky-600 dark:text-sky-300"> Jibson (2007)</span> and
              <span className="text-violet-600 dark:text-violet-300"> Ambraseys &amp; Menu (1988)</span>—
              show the prediction band; Ambraseys typically gives slightly larger displacement.
              The gap arises because the ML implicitly captures strength loss, topographic
              amplification and discontinuities.</>
            ) : (
              <><strong className="text-slate-600 dark:text-slate-300">Yorum:</strong> ML modeli
              genellikle daha düşük PGA'da risk işaretler; saf rijit-blok Newmark ise
              tetiklenmeyi daha geç (daha muhafazakâr) verir. İki ampirik Newmark bağıntısı
              —<span className="text-sky-600 dark:text-sky-300"> Jibson (2007)</span> ve
              <span className="text-violet-600 dark:text-violet-300"> Ambraseys &amp; Menu (1988)</span>—
              tahmin bandını gösterir; Ambraseys tipik olarak biraz daha büyük yer
              değiştirme verir. Aradaki fark, mukavemet kaybı, topografik büyütme ve
              süreksizliklerin ML tarafından örtük olarak yakalanmasından kaynaklanır.</>
            )}
          </p>
        </Card>
      </div>

      {/* Pilot yamaçlar — Newmark & Arias Yoğunluğu bilimsel figürü (danışman isteği) */}
      <Card>
        <CardTitle hint={t("Pilot ID 1327 (yamaç molozu · θ28°) ve ID 1353 (marn · θ22°) — dokümante geometri", "Pilot ID 1327 (slope debris · θ28°) and ID 1353 (marl · θ22°) — documented geometry")}>
          {t("Pilot Yamaçlar · Dₙ – PGA ve Dₙ – Arias Yoğunluğu", "Pilot Slopes · Dₙ – PGA and Dₙ – Arias Intensity")}
        </CardTitle>
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800">
          <img
            src={api.figureUrl("newmark_arias_models")}
            alt={t("Pilot yamaçlar için Newmark kalıcı yer değiştirmesi — PGA ve Arias Yoğunluğu panelleri, 10 cm serviceability limit", "Newmark permanent displacement for the pilot slopes — PGA and Arias Intensity panels, 10 cm serviceability limit")}
            className="w-full"
            loading="lazy"
          />
        </div>
        <div className="mt-3 grid gap-3 sm:grid-cols-3">
          <div className="rounded-lg bg-slate-50 px-3 py-2 text-xs leading-relaxed text-slate-600 dark:bg-slate-800/50 dark:text-slate-300">
            {en ? (
              <><strong className="text-slate-700 dark:text-slate-200">Left panel:</strong> Dₙ – PGA;
              two empirical relations (Jibson 2007 · Ambraseys &amp; Menu 1988). Each pilot's yield
              acceleration aᵧ was computed with Mohr–Coulomb + Newmark from the <em>real</em> documented geometry.</>
            ) : (
              <><strong className="text-slate-700 dark:text-slate-200">Sol panel:</strong> Dₙ – PGA;
              iki ampirik bağıntı (Jibson 2007 · Ambraseys &amp; Menu 1988). Her pilotun akma ivmesi
              aᵧ, Mohr–Coulomb + Newmark ile <em>gerçek</em> dokümante geometriden hesaplandı.</>
            )}
          </div>
          <div className="rounded-lg bg-slate-50 px-3 py-2 text-xs leading-relaxed text-slate-600 dark:bg-slate-800/50 dark:text-slate-300">
            <strong className="text-slate-700 dark:text-slate-200">{t("Sağ panel:", "Right panel:")}</strong>{" "}
            {t("Dₙ – Arias Yoğunluğu Iₐ (Jibson 2007, Denk. 9). Kırmızı çizgi 10 cm", "Dₙ – Arias Intensity Iₐ (Jibson 2007, Eq. 9). Red line: 10 cm")}{" "}
            <span className="font-medium text-rose-600 dark:text-rose-300">Serviceability Limit</span>.
          </div>
          <div className="rounded-lg bg-amber-50 px-3 py-2 text-xs leading-relaxed text-amber-900 dark:bg-amber-500/10 dark:text-amber-200">
            <strong>{t("Kısıt:", "Limitation:")}</strong>{" "}
            {t("Iₐ ekseni senaryo taramasıdır (gerçek kayıt zaman-serisi integrali değil); ampirik regresyonların tahmin bandı vardır.", "The Iₐ axis is a scenario sweep (not an integral of a recorded time series); the empirical regressions carry a prediction band.")}
          </div>
        </div>
      </Card>
    </div>
  );
}
