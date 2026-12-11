import { useEffect, useState } from "react";
import { api, Benchmark, CriticalPgaReport, FemPilot, Statistics, Summary } from "../api/client";
import { Card, CardTitle } from "../components/Card";
import MetricCard from "../components/MetricCard";
import Spinner from "../components/Spinner";
import { useLang, numLocale, lithoName } from "../i18n";

const FIGURES = [
  { key: "benchmark_auc", label: "Model Karşılaştırması", desc: "Mekânsal blok CV — ROC-AUC (tüm test ve yalnız dik arazi), 5 kat ort. ± std" , en: ["Model Comparison", "Spatial block CV — ROC-AUC (all test and steep terrain only), 5-fold mean ± std"] },
  { key: "auc_bootstrap_ci", label: "AUC güven aralığı", desc: "Havuzlanmış katlar-dışı ROC-AUC ve %95 mekânsal blok-bootstrap güven aralığı" , en: ["AUC confidence interval", "Pooled out-of-fold ROC-AUC with 95% spatial block-bootstrap confidence interval"] },
  { key: "calibration_reliability", label: "Kalibrasyon", desc: "Güvenilirlik eğrisi (tahmin edilen olasılık × gözlenen heyelan oranı) ve ECE" , en: ["Calibration", "Reliability curve (predicted probability × observed landslide rate) and ECE"] },
  { key: "benchmark_consistency", label: "Doğruluk × Fizik", desc: "AUC ile PGA-monotonluk ihlali düzlemi — sol üst en iyi" , en: ["Accuracy × Physics", "AUC vs PGA-monotonicity violation plane — top left is best"] },
  { key: "benchmark_pga_response", label: "PGA Tepkisi", desc: "Kısıtsız modellerde PGA artınca olasılık düşebiliyor; PINN v2 fizikle tutarlı" , en: ["PGA Response", "In unconstrained models probability can drop as PGA rises; PINN v2 stays physically consistent"] },
  { key: "critical_pga_uncertainty", label: "Kritik PGA", desc: "6 model (nihai + 5 CV katı) ortalama eğrisi, belirsizlik bandı ve Newmark referansı" , en: ["Critical PGA", "Mean curve of 6 models (final + 5 CV folds), uncertainty band and Newmark reference"] },
  { key: "critical_pga_design_table", label: "Tasarım Tablosu", desc: "Eğim sınıfı × litoloji için Kritik PGA" , en: ["Design Table", "Critical PGA by slope class × lithology"] },
  { key: "empirical_validation", label: "Ampirik Doğrulama", desc: "Gözlenen Frekans Oranı ile model olabilirlik oranı, aynı ızgarada" , en: ["Empirical Validation", "Observed Frequency Ratio vs model likelihood ratio on the same grid"] },
  { key: "shap_summary", label: "SHAP Önem", desc: "Özniteliklerin model kararına katkısı (litoloji tek grup)" , en: ["SHAP Importance", "Feature contributions to the model decision (lithology as one group)"] },
  { key: "training_history", label: "Eğitim Geçmişi", desc: "Kayıp, doğruluk ve fizik ceza bileşenleri" , en: ["Training History", "Loss, accuracy and physics-penalty components"] },
  { key: "confusion_matrix", label: "Karışıklık Matrisi", desc: "Mekânsal test bloklarında sınıflandırma" , en: ["Confusion Matrix", "Classification on spatial test blocks"] },
  { key: "susceptibility_map_real", label: "Duyarlılık Haritası", desc: "Bölgesel PINN v2 çıktısı" , en: ["Susceptibility Map", "Regional PINN v2 output"] },
  { key: "rainfall_scenario_curves", label: "Yağış senaryosu", desc: "Zemin doygunluğu m arttıkça PINN ve Newmark tetiklenme eğrileri" , en: ["Rainfall scenario", "PINN and Newmark triggering curves as soil saturation m increases"] },
  { key: "rainfall_maps", label: "Islak vs kuru harita", desc: "6 Şubat 2023 sabahı zemin nemiyle (ERA5-Land) duyarlılık ve fark" , en: ["Wet vs dry map", "Susceptibility and difference with soil moisture on the morning of 6 Feb 2023 (ERA5-Land)"] },
  { key: "frequency_ratio", label: "Frekans Oranı", desc: "Kocaman ve ark. yöntemiyle FR (litoloji Macrostrat PROXY)" , en: ["Frequency Ratio", "FR following Kocaman et al. (lithology: Macrostrat PROXY)"] },
  { key: "newmark_th_pilots", label: "Kayma simülasyonu", desc: "Pilot yamaçlarda gerçek AFAD kayıtlarıyla zaman-tanım Newmark kayması" , en: ["Slide simulation", "Time-domain Newmark sliding on the pilot slopes with real AFAD records"] },
  { key: "newmark_th_validation", label: "Newmark: kayıt vs regresyon", desc: "Zaman-tanım Newmark ile Jibson (2007) regresyonunun heyelan/arka plan ayrımı" , en: ["Newmark: record vs regression", "Landslide/background separation of time-domain Newmark vs the Jibson (2007) regression"] },
  { key: "fem_1353_plastic_strain", label: "FEM · 1353 kayma yüzeyi", desc: "FEM-SSR birikmiş plastik kayma gerinmesi" , en: ["FEM · 1353 slip surface", "FEM-SSR accumulated plastic shear strain"] },
  { key: "fem_1353_displacement", label: "FEM · 1353 mekanizma", desc: "Göçme anındaki artımsal yer değiştirme" , en: ["FEM · 1353 mechanism", "Incremental displacement at failure"] },
  { key: "fem_1327_plastic_strain", label: "FEM · 1327 kayma yüzeyi", desc: "Kohezyonsuz kolüvyonda yüzeysel kayma" , en: ["FEM · 1327 slip surface", "Shallow sliding in cohesionless colluvium"] },
  { key: "pga_fs_curve_ID1353", label: "FS–kₕ · 1353", desc: "Psödo-statik FS ve FEM kritik ivmesi" , en: ["FS–kₕ · 1353", "Pseudo-static FS and FEM critical acceleration"] },
];

const ORDER = [
  "pinn_v2_L", "pinn_v2_L_nolitho", "gbm_mono_L", "mlp_L", "gbm_L", "rf_L", "logreg_L",
  "pinn_v2", "gbm_mono", "pinn_v1", "mlp", "gbm", "rf", "logreg", "newmark", "pinn_v2_nophysfeat",
];
const f3 = (v?: number | null) => (v == null ? "—" : v.toFixed(3));
const fp = (v?: number | null) => (v == null ? "—" : v < 0.001 ? "< 0.001" : v.toFixed(3));
const UNCONSTRAINED = ["rf", "gbm", "rf_L", "gbm_L"];

function violationRange(b: Benchmark, en = false): string {
  const v = UNCONSTRAINED.map((k) => b.models[k]?.mono_violation_rate?.mean).filter((x): x is number => x != null);
  if (!v.length) return "—";
  const r = `${Math.round(100 * Math.min(...v))}–${Math.round(100 * Math.max(...v))}`;
  return en ? `${r}%` : `%${r}`;
}
const f2 = (v?: number | null) => (v == null ? "—" : v.toFixed(2));

export default function Results() {
  const { lang, t, tb } = useLang();
  const en = lang === "en";
  const [s, setS] = useState<Summary | null>(null);
  const [b, setB] = useState<Benchmark | null>(null);
  const [c, setC] = useState<CriticalPgaReport | null>(null);
  const [fem, setFem] = useState<FemPilot[] | null>(null);
  const [st, setSt] = useState<Statistics | null>(null);
  const [tab, setTab] = useState(FIGURES[0].key);

  useEffect(() => {
    api.summary().then(setS).catch(() => {});
    api.benchmark().then(setB).catch(() => {});
    api.criticalReport().then(setC).catch(() => {});
    api.fem().then(setFem).catch(() => {});
    api.statistics().then(setSt).catch(() => {});
  }, []);

  const active = FIGURES.find((f) => f.key === tab)!;
  const cp = c?.critical_pga;
  const cv = s?.cv;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
          {t("Model Sonuçları ve Değerlendirme", "Model Results and Evaluation")}
        </h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          {t(
            "Mekânsal blok (0.25° ≈ 25 km) ayrımı: test blokları coğrafi olarak eğitimden ayrıktır; komşu heyelanlardan sızıntı yoktur. Karar eşiği yalnız doğrulama bloklarında seçilir.",
            "Spatial block (0.25° ≈ 25 km) split: test blocks are geographically disjoint from training, so there is no leakage from neighbouring landslides. The decision threshold is chosen on validation blocks only.",
          )}
        </p>
      </div>

      {s ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <MetricCard
            label="ROC–AUC (CV)"
            value={cv?.roc_auc ? cv.roc_auc.mean.toFixed(3) : s.roc_auc.toFixed(3)}
            accent="brand"
            sub={cv?.roc_auc ? t(`± ${cv.roc_auc.std.toFixed(3)} · 5 mekânsal kat · ayrık test ${s.roc_auc.toFixed(3)}`, `± ${cv.roc_auc.std.toFixed(3)} · 5 spatial folds · held-out test ${s.roc_auc.toFixed(3)}`) : t("Ayrık test blokları", "Held-out test blocks")}
          />
          <MetricCard
            label={t("Dik arazide AUC", "AUC on steep terrain")}
            value={(cv?.roc_auc_steep?.mean ?? s.roc_auc_steep ?? 0).toFixed(3)}
            accent="sky"
            sub={t("Yalnız eğim ≥ 15° — eğim dışı ayırma gücü", "Slope ≥ 15° only — discrimination beyond slope")}
          />
          <MetricCard
            label={t("Fizik ihlali", "Physics violation")}
            value={`${(100 * (cv?.mono_violation_rate?.mean ?? s.mono_violation_rate ?? 0)).toFixed(1)}%`}
            accent="emerald"
            sub={t(`PGA artınca P düşen örnek oranı${b ? ` (kısıtsız modeller ${violationRange(b)})` : ""}`, `Share of samples whose P drops as PGA rises${b ? ` (unconstrained models ${violationRange(b, true)})` : ""}`)}
          />
          <MetricCard label={t("F1 Skoru", "F1 Score")} value={s.f1.toFixed(2)} accent="amber" sub={`Recall ${(s.recall * 100).toFixed(0)}% · Precision ${(s.precision * 100).toFixed(0)}%`} />
          <MetricCard label="Kappa" value={(s.kappa ?? 0).toFixed(2)} accent="violet" sub={`Brier ${(s as Summary & { brier?: number }).brier?.toFixed(3) ?? "—"}`} />
          <MetricCard
            label={t("Kritik PGA", "Critical PGA")}
            value={f2(cp?.critical_pga_g ?? s.critical_pga_ml)}
            unit="g"
            accent="rose"
            sub={cp?.ensemble_range_g ? t(`6 model aralığı ${f2(cp.ensemble_range_g[0])}–${f2(cp.ensemble_range_g[1])} g`, `6-model range ${f2(cp.ensemble_range_g[0])}–${f2(cp.ensemble_range_g[1])} g`) : t("ML tetiklenme eşiği", "ML triggering threshold")}
          />
        </div>
      ) : (
        <Spinner />
      )}

      {/* Model karşılaştırması */}
      <Card>
        <CardTitle hint={t("5 katlı mekânsal blok CV, ortalama ± std", "5-fold spatial block CV, mean ± std")}>{t("Karşılaştırmalı Değerlendirme", "Comparative Evaluation")}</CardTitle>
        {b ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-left text-xs uppercase tracking-wide text-slate-500 dark:border-slate-800 dark:text-slate-400">
                  <th className="py-2 pr-3">Model</th>
                  <th className="py-2 pr-3 text-right">ROC-AUC</th>
                  <th className="py-2 pr-3 text-right">{t("Dik arazi AUC", "Steep terrain AUC")}</th>
                  <th className="py-2 pr-3 text-right">PR-AUC</th>
                  <th className="py-2 pr-3 text-right">F1</th>
                  <th className="py-2 pr-3 text-right">Brier</th>
                  <th className="py-2 text-right">{t("PGA-monotonluk ihlali", "PGA-monotonicity violation")}</th>
                </tr>
              </thead>
              <tbody>
                {ORDER.filter((k) => b.models[k]).map((k) => {
                  const m = b.models[k];
                  const hi = k === (s?.model_version ?? "pinn_v2");
                  const viol = m.mono_violation_rate?.mean;
                  return (
                    <tr
                      key={k}
                      className={`border-b border-slate-100 dark:border-slate-800/60 ${hi ? "bg-brand-50 font-semibold dark:bg-brand-900/20" : ""}`}
                    >
                      <td className="py-2 pr-3 text-slate-800 dark:text-slate-100">{tb(m.label)}</td>
                      <td className="py-2 pr-3 text-right tabular-nums">
                        {f3(m.roc_auc?.mean)} <span className="text-xs text-slate-400">± {f3(m.roc_auc?.std)}</span>
                      </td>
                      <td className="py-2 pr-3 text-right tabular-nums">{f3(m.roc_auc_steep?.mean)}</td>
                      <td className="py-2 pr-3 text-right tabular-nums">{f3(m.pr_auc?.mean)}</td>
                      <td className="py-2 pr-3 text-right tabular-nums">{f3(m.f1?.mean)}</td>
                      <td className="py-2 pr-3 text-right tabular-nums">{f3(m.brier?.mean)}</td>
                      <td className={`py-2 text-right tabular-nums ${viol != null && viol > 0.1 ? "text-rose-600 dark:text-rose-300" : "text-emerald-700 dark:text-emerald-300"}`}>
                        {viol == null ? "—" : `${(100 * viol).toFixed(1)}%`}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <p className="mt-3 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              {t(
                `"+ katmanlar": açık kaynak ek katmanlar (pürüzlülük, rölyef, eğrilik, TWI, dereye ve faya uzaklık, Vs30, kil/kum, arazi örtüsü) eklenmiş aynı model. Öğrenen modeller benzer ayırma gücüne ulaşır; ayırt edici olan fiziksel tutarlılıktır. Kısıtsız RF/GBM örneklerin ${violationRange(b)}'ünde PGA arttıkça heyelan olasılığını düşürür — Kritik PGA taraması için kabul edilemez. Fizik kısıtlı modeller (PINN v2, monoton GBM) bu ihlali ~%0'a indirir.`,
                `"+ layers": the same model with open-source extra layers (roughness, relief, curvature, TWI, distance to streams and faults, Vs30, clay/sand, land cover). The learning models reach similar discrimination; what sets them apart is physical consistency. Unconstrained RF/GBM lower the landslide probability as PGA rises in ${violationRange(b, true)} of samples — unacceptable for a Critical PGA sweep. Physics-constrained models (PINN v2, monotonic GBM) cut this violation to ~0%.`,
              )}
              {b.reference_polygon_split_pinn_v2 && (
                <>
                  {" "}{t(
                    `Aynı PINN v2, v1'in rastgele-poligon ayrımında AUC ${f3(b.reference_polygon_split_pinn_v2.roc_auc)} verir — v1'in 0.963'ü bu iyimser protokolden gelir.`,
                    `The same PINN v2 gives AUC ${f3(b.reference_polygon_split_pinn_v2.roc_auc)} on v1's random-polygon split — v1's 0.963 comes from that optimistic protocol.`,
                  )}
                </>
              )}
            </p>
          </div>
        ) : (
          <p className="text-sm text-slate-500">{t("Karşılaştırma sonucu yok — scripts/09_benchmark.py çalıştırın.", "No comparison results — run scripts/09_benchmark.py.")}</p>
        )}
      </Card>

      {/* İstatistiksel anlamlılık ve kalibrasyon */}
      <Card>
        <CardTitle hint={t("Katlar-dışı tahminler · 0.25° blok bootstrap · Holm düzeltmeli p", "Out-of-fold predictions · 0.25° block bootstrap · Holm-corrected p")}>
          {t("Güven Aralıkları, Anlamlılık ve Kalibrasyon", "Confidence Intervals, Significance and Calibration")}
        </CardTitle>
        {st ? <StatsTable st={st} /> : (
          <p className="text-sm text-slate-500">{t("İstatistik sonucu yok — scripts/18_statistical_evaluation.py çalıştırın.", "No statistics — run scripts/18_statistical_evaluation.py.")}</p>
        )}
      </Card>

      {/* Kritik PGA */}
      {c && cp && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <CardTitle hint={tb(cp.definition)}>{t("Kritik PGA ve Belirsizlik", "Critical PGA and Uncertainty")}</CardTitle>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
              <dt className="text-slate-500 dark:text-slate-400">{t("Kritik PGA", "Critical PGA")} (P = 0.5)</dt>
              <dd className="text-right font-semibold tabular-nums">{f2(cp.critical_pga_g)} g</dd>
              <dt className="text-slate-500 dark:text-slate-400">{t("Tekil model aralığı", "Individual model range")}</dt>
              <dd className="text-right tabular-nums">
                {cp.ensemble_range_g ? `${f2(cp.ensemble_range_g[0])}–${f2(cp.ensemble_range_g[1])} g` : "—"}
              </dd>
              <dt className="text-slate-500 dark:text-slate-400">{t("Hücre bootstrap %95", "Cell bootstrap 95%")}</dt>
              <dd className="text-right tabular-nums">
                {cp.bootstrap_95ci_g ? `${f2(cp.bootstrap_95ci_g[0])}–${f2(cp.bootstrap_95ci_g[1])} g` : "—"}
              </dd>
              <dt className="text-slate-500 dark:text-slate-400">{t("Başlangıç", "Onset")} (LR = 1)</dt>
              <dd className="text-right tabular-nums">{f2(cp.onset_lr1_g)} g</dd>
              <dt className="text-slate-500 dark:text-slate-400">{t("Ampirik başlangıç", "Empirical onset")} (FR = 1)</dt>
              <dd className="text-right tabular-nums">{f2(c.empirical_validation.empirical_critical_pga_fr1_g)} g</dd>
              <dt className="text-slate-500 dark:text-slate-400">{t("Newmark (Dn ≥ 10 cm, %50)", "Newmark (Dn ≥ 10 cm, 50%)")}</dt>
              <dd className="text-right tabular-nums">{f2(cp.newmark_critical_pga_g)} g</dd>
              <dt className="text-slate-500 dark:text-slate-400">{t("Gözlem–model Spearman ρ", "Observed–model Spearman ρ")}</dt>
              <dd className="text-right tabular-nums">{f2(c.empirical_validation.spearman_binned)}</dd>
            </dl>
            {c.neg_ratio_sensitivity && (
              <div className="mt-4">
                <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  {t("Örnekleme oranı duyarlılığı (3 tohum)", "Sampling-ratio sensitivity (3 seeds)")}
                </p>
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-xs text-slate-500 dark:text-slate-400">
                      <th className="py-1">Neg/Poz</th>
                      <th className="py-1 text-right">{t("Kritik PGA", "Critical PGA")} (P=0.5)</th>
                      <th className="py-1 text-right">{t("Başlangıç", "Onset")} (LR=1)</th>
                      <th className="py-1 text-right">AUC</th>
                    </tr>
                  </thead>
                  <tbody>
                    {c.neg_ratio_sensitivity.map((r) => (
                      <tr key={r.neg_pos_ratio} className="border-t border-slate-100 dark:border-slate-800/60">
                        <td className="py-1 tabular-nums">{r.neg_pos_ratio}</td>
                        <td className="py-1 text-right tabular-nums">
                          {f2(r["critical_pga_at_0.5_mean"])} ± {f2(r["critical_pga_at_0.5_sd"])} g
                        </td>
                        <td className="py-1 text-right tabular-nums">{f2(r.critical_pga_onset_lr1_mean)} g</td>
                        <td className="py-1 text-right tabular-nums">{f3(r.test_roc_auc_mean)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p className="mt-2 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                  {t(
                    "P = 0.5 eşiği LR = Neg/Poz oranına karşılık geldiğinden örnekleme tasarımına bağlıdır; ayırma gücü (AUC) ise değişmez. Kritik PGA bu nedenle aralığıyla birlikte raporlanır.",
                    "Because the P = 0.5 threshold corresponds to LR = Neg/Pos ratio, it depends on the sampling design, while discrimination (AUC) does not change. Critical PGA is therefore reported with its range.",
                  )}
                </p>
              </div>
            )}
          </Card>

          <Card>
            <CardTitle hint={t("P = 0.5 · 6 model ortalama eğrisi · — : 1.5 g'ye kadar ulaşılmaz", "P = 0.5 · 6-model mean curve · — : not reached up to 1.5 g")}>
              {t("Tasarım Tablosu — Eğim × Litoloji", "Design Table — Slope × Lithology")}
            </CardTitle>
            {c.design_table && c.design_table.length ? (
              <DesignTable rows={c.design_table} />
            ) : (
              <p className="text-sm text-slate-500">{t("Tablo yok.", "No table.")}</p>
            )}
          </Card>
        </div>
      )}

      {/* FEM */}
      {fem && fem.length > 0 && (
        <Card>
          <CardTitle hint={t("Griffiths & Lane (1999) elasto-viskoplastik SSR · 2B idealize kesit (H = 20 m)", "Griffiths & Lane (1999) elasto-viscoplastic SSR · idealised 2D section (H = 20 m)")}>
            {t("FEM Pilot Analizi — Sonsuz Şev ile Karşılaştırma", "FEM Pilot Analysis — Comparison with Infinite Slope")}
          </CardTitle>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-left text-xs uppercase tracking-wide text-slate-500 dark:border-slate-800 dark:text-slate-400">
                  <th className="py-2 pr-3">Pilot</th>
                  <th className="py-2 pr-3 text-right">FS FEM</th>
                  <th className="py-2 pr-3 text-right">{t("FS sonsuz şev", "FS infinite slope")}</th>
                  <th className="py-2 pr-3 text-right">Kᵧ FEM</th>
                  <th className="py-2 pr-3 text-right">{t("Kᵧ sonsuz şev", "Kᵧ infinite slope")}</th>
                  <th className="py-2 pr-3 text-right">PGA</th>
                  <th className="py-2 text-right">{t("Dₙ (Kᵧ FEM / sonsuz)", "Dₙ (Kᵧ FEM / infinite)")}</th>
                </tr>
              </thead>
              <tbody>
                {fem.map((p) => (
                  <tr key={p.slope_id} className="border-b border-slate-100 dark:border-slate-800/60">
                    <td className="py-2 pr-3">
                      <span className="font-semibold">ID {p.slope_id}</span>{" "}
                      <span className="text-slate-500 dark:text-slate-400">
                        {lithoName(p.lithology, lang)}, θ = {p.theta_deg}°, c′ = {p.c_kpa} kPa, φ′ = {p.phi_deg}°
                      </span>
                    </td>
                    <td className="py-2 pr-3 text-right tabular-nums">{f2(p.fs_fem)}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">{f2(p.fs_infinite_slope)}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">{f3(p.ky_fem_g)} g</td>
                    <td className="py-2 pr-3 text-right tabular-nums">{f3(p.ky_infinite_slope_g)} g</td>
                    <td className="py-2 pr-3 text-right tabular-nums">{f2(p.actual_pga_g)} g</td>
                    <td className="py-2 text-right tabular-nums">
                      {p.dn_newmark_ky_fem_cm.toFixed(1)} / {p.dn_newmark_ky_infinite_cm.toFixed(1)} cm
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* Figür sekmeleri */}
      <Card>
        <div className="mb-4 flex flex-wrap gap-2">
          {FIGURES.map((f) => (
            <button
              key={f.key}
              onClick={() => setTab(f.key)}
              className={`rounded-lg px-3 py-1.5 text-sm font-medium transition ${
                tab === f.key
                  ? "bg-brand-600 text-white"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
              }`}
            >
              {en ? f.en[0] : f.label}
            </button>
          ))}
        </div>
        <p className="mb-3 text-sm text-slate-500 dark:text-slate-400">{en ? active.en[1] : active.desc}</p>
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-950">
          <img
            src={api.figureUrl(active.key)}
            alt={en ? active.en[0] : active.label}
            className="mx-auto max-h-[560px] w-full object-contain"
            loading="lazy"
          />
        </div>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardTitle hint={t("Öznitelik önem sıralaması (SHAP, GradientExplainer)", "Feature importance ranking (SHAP, GradientExplainer)")}>{t("Model Yorumu", "Model Interpretation")}</CardTitle>
          {s && (
            <div className="space-y-2">
              {s.shap_order.map((feat, i) => (
                <div key={feat} className="flex items-center gap-3">
                  <span className="grid h-6 w-6 place-items-center rounded-md bg-brand-100 text-xs font-bold text-brand-700 dark:bg-brand-900/40 dark:text-brand-200">
                    {i + 1}
                  </span>
                  <span className="text-sm text-slate-700 dark:text-slate-200">{tb(feat)}</span>
                </div>
              ))}
            </div>
          )}
          <p className="mt-4 text-sm leading-relaxed text-slate-500 dark:text-slate-400">
            {t(
              "Eğim baskın etken; ardından PGA, yükseklik ve litoloji gelir. Fizik türetilmiş girdiler (Kᵧ, Dₙ) ayırma gücüne az katkı verir — eğim, litoloji ve PGA'nın deterministik fonksiyonlarıdır — ancak fizik kısıtının kurulmasını ve yorumlanabilirliği sağlarlar.",
              "Slope is the dominant factor, followed by PGA, elevation and lithology. Physics-derived inputs (Kᵧ, Dₙ) add little discrimination — they are deterministic functions of slope, lithology and PGA — but they enable the physics constraint and interpretability.",
            )}
          </p>
        </Card>

        <Card className="border-amber-200 dark:border-amber-900/50">
          <CardTitle hint={t("Bilimsel şeffaflık", "Scientific transparency")}>{t("Kısıtlar ve Dürüstlük Notu", "Limitations and Honesty Note")}</CardTitle>
          <ul className="space-y-3 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            {s &&
              Object.entries(s.notes).map(([k, v]) => (
                <li key={k} className="flex gap-2">
                  <span className="text-amber-500">◆</span>
                  <span>{tb(v)}</span>
                </li>
              ))}
          </ul>
          {s && (
            <div className="mt-4 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-500 dark:bg-slate-800/50 dark:text-slate-400">
              {t("Veri", "Data")}: {tb(s.earthquake)} · {s.n_samples.toLocaleString(numLocale(lang))} {t("örnek", "samples")} · {s.n_features} {t("öznitelik", "features")} ·
              {t(" ayrım", " split")}: {tb(s.split)} · model: {s.model_version ?? "pinn_v1"}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}

function StatsTable({ st }: { st: Statistics }) {
  const { t, tb } = useLang();
  const ref = st.protocol.reference_model;
  const cmp = Object.fromEntries(st.comparisons_vs_reference.map((c) => [c.model, c]));
  const keys = ORDER.filter((k) => st.models[k]);
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[760px] text-sm">
        <thead>
          <tr className="border-b border-slate-200 text-left text-xs uppercase tracking-wide text-slate-500 dark:border-slate-800 dark:text-slate-400">
            <th className="py-2 pr-3">Model</th>
            <th className="py-2 pr-3 text-right">{t("AUC [%95 GA]", "AUC [95% CI]")}</th>
            <th className="py-2 pr-3 text-right">{t("Dik arazi AUC [%95 GA]", "Steep terrain AUC [95% CI]")}</th>
            <th className="py-2 pr-3 text-right">ECE</th>
            <th className="py-2 pr-3 text-right">{t("ΔAUC (nihai − model) [%95 GA]", "ΔAUC (final − model) [95% CI]")}</th>
            <th className="py-2 pr-3 text-right">p (bootstrap)</th>
            <th className="py-2 text-right">p (DeLong)</th>
          </tr>
        </thead>
        <tbody>
          {keys.map((k) => {
            const m = st.models[k];
            const c = cmp[k];
            const sig = c && c.p_block_bootstrap_holm < 0.05;
            return (
              <tr key={k} className={`border-b border-slate-100 dark:border-slate-800/60 ${k === ref ? "bg-brand-50 font-semibold dark:bg-brand-900/20" : ""}`}>
                <td className="py-2 pr-3 text-slate-800 dark:text-slate-100">{tb(m.label)}</td>
                <td className="py-2 pr-3 text-right tabular-nums">
                  {f3(m.roc_auc.value)} <span className="text-xs text-slate-400">[{f3(m.roc_auc.ci95[0])}, {f3(m.roc_auc.ci95[1])}]</span>
                </td>
                <td className="py-2 pr-3 text-right tabular-nums">
                  {m.roc_auc_steep ? <>{f3(m.roc_auc_steep.value)} <span className="text-xs text-slate-400">[{f3(m.roc_auc_steep.ci95[0])}, {f3(m.roc_auc_steep.ci95[1])}]</span></> : "—"}
                </td>
                <td className="py-2 pr-3 text-right tabular-nums">{f3(m.ece)}</td>
                <td className="py-2 pr-3 text-right tabular-nums">
                  {c ? <>{c.delta_auc >= 0 ? "+" : ""}{f3(c.delta_auc)} <span className="text-xs text-slate-400">[{f3(c.delta_auc_ci95_block_bootstrap[0])}, {f3(c.delta_auc_ci95_block_bootstrap[1])}]</span></> : t("referans", "reference")}
                </td>
                <td className={`py-2 pr-3 text-right tabular-nums ${c ? (sig ? "text-emerald-700 dark:text-emerald-300" : "text-slate-500") : ""}`}>
                  {c ? fp(c.p_block_bootstrap_holm) : "—"}
                </td>
                <td className="py-2 text-right tabular-nums">{c ? fp(c.p_delong_holm) : "—"}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <ul className="mt-3 list-disc space-y-1 pl-5 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
        <li>
          {t(
            `Birincil test mekânsal blok bootstrap'tır (${st.protocol.n_bootstrap} tekrar, ${st.protocol.n_blocks} blok): GA sıfırı içermiyorsa fark anlamlıdır.`,
            `The primary test is a spatial block bootstrap (${st.protocol.n_bootstrap} resamples, ${st.protocol.n_blocks} blocks): the difference is significant if the CI excludes zero.`,
          )}
        </li>
        {st.protocol.notes.map((n) => <li key={n}>{tb(n)}</li>)}
      </ul>
    </div>
  );
}

function DesignTable({ rows }: { rows: CriticalPgaReport["design_table"] & {} }) {
  const { lang, t } = useLang();
  const classes = Array.from(new Set(rows.map((r) => r.slope_class))).sort(
    (a, b) => (rows.find((r) => r.slope_class === a)!.slope_lo - rows.find((r) => r.slope_class === b)!.slope_lo),
  );
  const lithos = Array.from(new Set(rows.map((r) => r.litho))).sort();
  const cell = (l: string, cl: string) => rows.find((r) => r.litho === l && r.slope_class === cl);
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-slate-200 text-left text-xs uppercase tracking-wide text-slate-500 dark:border-slate-800 dark:text-slate-400">
            <th className="py-2 pr-3">{t("Litoloji", "Lithology")}</th>
            {classes.map((cl) => (
              <th key={cl} className="py-2 pr-3 text-right">
                {t("Eğim", "Slope")} {cl}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {lithos.map((l) => (
            <tr key={l} className="border-b border-slate-100 dark:border-slate-800/60">
              <td className="py-1.5 pr-3 text-slate-700 dark:text-slate-200">{lithoName(l, lang)}</td>
              {classes.map((cl) => {
                const r = cell(l, cl);
                return (
                  <td key={cl} className="py-1.5 pr-3 text-right tabular-nums" title={r ? t(`n = ${r.n_cells} hücre · aralık ${f2(r.range_lo_g)}–${f2(r.range_hi_g)} g`, `n = ${r.n_cells} cells · range ${f2(r.range_lo_g)}–${f2(r.range_hi_g)} g`) : ""}>
                    {r ? (r.critical_pga_g == null ? "—" : `${r.critical_pga_g.toFixed(2)} g`) : <span className="text-slate-300 dark:text-slate-600">·</span>}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
        {t("· : bu sınıfta yeterli hücre yok (< 40). Hücrenin üzerine gelince model aralığı görünür.", "· : not enough cells in this class (< 40). Hover a cell to see the model range.")}
      </p>
    </div>
  );
}
