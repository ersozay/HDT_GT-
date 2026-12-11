import { useEffect, useState } from "react";
import { api, Validation as ValidationData } from "../api/client";
import { Card, CardTitle } from "../components/Card";
import Spinner from "../components/Spinner";
import { useLang } from "../i18n";

export default function Validation() {
  const { lang, t, tb } = useLang();
  const en = lang === "en";
  const [v, setV] = useState<ValidationData | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    api
      .validation()
      .then(setV)
      .catch((e) => setErr(String(e)));
  }, []);

  if (err) {
    return (
      <div className="rounded-xl bg-rose-50 p-4 text-sm text-rose-700 dark:bg-rose-900/30 dark:text-rose-200">
        {t("Doğrulama verisi alınamadı", "Could not load validation data")}: {err}
      </div>
    );
  }
  if (!v) {
    return (
      <div className="flex h-96 items-center justify-center">
        <Spinner label={t("Doğrulama yükleniyor…", "Loading validation…")} />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
          {tb(v.title)}
        </h1>
        <p className="mt-1 max-w-3xl text-sm text-slate-500 dark:text-slate-400">
          {tb(v.method)}
        </p>
      </div>

      {/* Yayınlanmış olay künyesi */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {Object.entries(v.published).map(([k, val]) => (
          <div
            key={k}
            className="rounded-xl border border-slate-200 p-4 dark:border-slate-800"
          >
            <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
              {labelize(k, en)}
            </div>
            <div className="mt-1 text-sm font-medium text-slate-700 dark:text-slate-200">
              {tb(String(val))}
            </div>
          </div>
        ))}
      </div>

      {/* Yayınlanmış bağımsız çalışma — aynı deprem (Wang vd. 2026, Nature) */}
      <Card>
        <CardTitle hint={t("Aynı 2023 Kahramanmaraş depremi · bağımsız yayınlanmış çalışma", "Same 2023 Kahramanmaraş earthquake · independent published study")}>
          {t("Bağımsız Yayınlanmış Kıyas — Wang vd. (2026, Nature)", "Independent Published Comparison — Wang et al. (2026, Nature)")}
        </CardTitle>
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="space-y-2.5 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            <p>
              <strong className="text-slate-700 dark:text-slate-200">
                Wang, Dahal, van Westen, Görüm &amp; Tanyaş (2026)
              </strong>{" "}
              — <em>Communications Earth &amp; Environment</em> (Nature Portfolio),
              7:521 — {t("aynı 2023 Kahramanmaraş dizisini", "studies the same 2023 Kahramanmaraş sequence")} (Pazarcık M<sub>w</sub>7.8 +
              Elbistan M<sub>w</sub>7.5){t(" inceler.", ".")}
            </p>
            {en ? (
              <>
                <p>
                  The shared foundations match this thesis: the <strong>Mohr–Coulomb</strong>{" "}
                  failure criterion and the <strong>USGS composite PGA envelope</strong>{" "}
                  (max. ≈ 1.27 g in theirs, 1.31 g here). Lithology-based slope units and
                  the Wenchuan (2008) legacy-effect reference are also shared.
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Difference: Wang et al. estimate slope-strength change by <strong>InSAR</strong>{" "}
                  deformation inversion + Hoek–Brown; this thesis turns strength into a
                  <strong> critical PGA</strong> with <strong>PINN + Newmark</strong>. The
                  approaches are complementary.
                </p>
              </>
            ) : (
              <>
                <p>
                  Ortak temeller bu tezle örtüşür: <strong>Mohr–Coulomb</strong>{" "}
                  yenilme ölçütü ve <strong>USGS bileşik PGA zarfı</strong>{" "}
                  (onlarda maks. ≈ 1.27 g, bu projede 1.31 g). Ayrıca litoloji-tabanlı
                  şev birimleri ve Wenchuan (2008) miras etkisi referansı paylaşılır.
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Fark: Wang vd. şev dayanımı değişimini <strong>InSAR</strong>{" "}
                  deformasyonu tersinimi + Hoek–Brown ile kestirir; bu tez dayanımı
                  <strong> PINN + Newmark</strong> ile <strong>kritik PGA</strong>'ya
                  çevirir. Yaklaşımlar tamamlayıcıdır.
                </p>
              </>
            )}
          </div>
          <div className="grid content-start gap-3">
            <div className="rounded-xl border border-slate-200 p-3 dark:border-slate-800">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                {t("Çalışma alanı (Wang vd.)", "Study area (Wang et al.)")}
              </div>
              <div className="mt-1 text-sm font-medium text-slate-700 dark:text-slate-200">
                {t("51.287 km²", "51,287 km²")} · 2023 Kahramanmaraş
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 dark:border-rose-500/30 dark:bg-rose-500/10">
                <div className="text-[11px] font-semibold uppercase tracking-wide text-rose-500 dark:text-rose-300">
                  {t("Zayıflayan şev", "Weakened slopes")}
                </div>
                <div className="mt-1 text-sm font-semibold text-rose-700 dark:text-rose-200">
                  {t("~%59 (~13.000 km²)", "~59% (~13,000 km²)")}
                </div>
              </div>
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 dark:border-emerald-500/30 dark:bg-emerald-500/10">
                <div className="text-[11px] font-semibold uppercase tracking-wide text-emerald-600 dark:text-emerald-300">
                  {t("Güçlenen şev", "Strengthened slopes")}
                </div>
                <div className="mt-1 text-sm font-semibold text-emerald-700 dark:text-emerald-200">
                  {t("~%7 (~1.000 km²)", "~7% (~1,000 km²)")}
                </div>
              </div>
            </div>
            <div className="rounded-xl border border-amber-300/60 bg-amber-50 p-3 text-xs leading-relaxed text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
              {en ? (
                <><strong>Limitation:</strong> This is a <em>literature positioning</em> based on a
                shared physical basis and input (PGA envelope, Mohr–Coulomb); our model output has
                not been numerically cross-validated pixel by pixel against the Wang et al. strength map.</>
              ) : (
                <><strong>Kısıt:</strong> Bu, ortak fiziksel temel ve girdi (PGA
                zarfı, Mohr–Coulomb) üzerinden bir <em>literatür konumlandırmasıdır</em>;
                modelimizin çıktısının Wang vd. dayanım haritasıyla sayısal
                piksel-bazlı çapraz doğrulaması yapılmamıştır.</>
              )}
            </div>
          </div>
        </div>
      </Card>

      {/* Figür */}
      <Card>
        <CardTitle hint={t("Global Newmark eğrileri · yayınlanmış istatistikle karşılaştırma", "Global Newmark curves · comparison with published statistics")}>
          {t("Wenchuan Fizik-Transfer Figürü", "Wenchuan Physics-Transfer Figure")}
        </CardTitle>
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800">
          <img
            src={api.figureUrl("wenchuan_validation")}
            alt={t("Wenchuan fizik-transfer doğrulama figürü", "Wenchuan physics-transfer validation figure")}
            className="w-full"
            loading="lazy"
          />
        </div>
      </Card>

      {/* Karşılaştırma tablosu */}
      <Card>
        <CardTitle hint={t(`Dₙ eşiği ${v.dn_threshold_cm} cm`, `Dₙ threshold ${v.dn_threshold_cm} cm`)}>
          {t("Karşılaştırma Tablosu", "Comparison Table")}
        </CardTitle>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-left text-xs uppercase tracking-wide text-slate-400 dark:border-slate-700">
                <th className="py-2 pr-3">PGA (g)</th>
                <th className="py-2 pr-3">{t("Yamaç sınıfı", "Slope class")}</th>
                <th className="py-2 pr-3 tabular-nums">kᵧ (g)</th>
                <th className="py-2 pr-3 tabular-nums">Dₙ · Jibson</th>
                <th className="py-2 pr-3 tabular-nums">Dₙ · Ambraseys</th>
                <th className="py-2 pr-3">{t("Tetiklenme", "Triggering")}</th>
              </tr>
            </thead>
            <tbody>
              {v.comparison.map((c, i) => {
                const trig = c.triggered_jibson || c.triggered_ambraseys;
                return (
                  <tr
                    key={i}
                    className="border-b border-slate-100 dark:border-slate-800/60"
                  >
                    <td className="py-2 pr-3 font-semibold tabular-nums text-slate-700 dark:text-slate-200">
                      {c.pga_g.toFixed(1)}
                    </td>
                    <td className="py-2 pr-3 text-slate-600 dark:text-slate-300">
                      {tb(c.class)}
                    </td>
                    <td className="py-2 pr-3 tabular-nums text-slate-500 dark:text-slate-400">
                      {c.ky_g.toFixed(2)}
                    </td>
                    <td className="py-2 pr-3 tabular-nums text-sky-600 dark:text-sky-300">
                      {c.dn_jibson_cm.toFixed(1)} cm
                    </td>
                    <td className="py-2 pr-3 tabular-nums text-violet-600 dark:text-violet-300">
                      {c.dn_ambraseys_cm.toFixed(1)} cm
                    </td>
                    <td className="py-2 pr-3">
                      <span
                        className={`inline-block rounded-full px-2 py-0.5 text-[11px] font-medium ${
                          trig
                            ? "bg-rose-100 text-rose-700 dark:bg-rose-900/40 dark:text-rose-200"
                            : "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-200"
                        }`}
                      >
                        {trig ? "Dₙ ≥ 10 cm" : "Dₙ < 10 cm"}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
          {en ? (
            <>Expected behaviour: high PGA + steep/weak slope (low kᵧ) → large Dₙ →
            widespread triggering; this is <em>qualitatively</em> consistent with the ~197,000
            Wenchuan landslides concentrating on steep slopes with high PGA.</>
          ) : (
            <>Beklenen davranış: yüksek PGA + dik/zayıf yamaç (düşük kᵧ) → büyük Dₙ →
            yaygın tetiklenme; bu, Wenchuan'da gözlenen ~197.000 heyelanın dik yamaç +
            yüksek PGA bölgelerinde yoğunlaşmasıyla <em>niteliksel olarak</em> tutarlıdır.</>
          )}
        </p>
      </Card>

      {/* Kaynaklar + kısıtlar */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardTitle>{t("Kaynaklar", "References")}</CardTitle>
          <ul className="space-y-1.5 text-sm text-slate-600 dark:text-slate-300">
            {v.sources.map((s, i) => (
              <li key={i}>{s}</li>
            ))}
          </ul>
        </Card>

        <Card className="border-amber-300/60 bg-amber-50 dark:border-amber-500/30 dark:bg-amber-500/10">
          <CardTitle hint={t("Bilimsel şeffaflık", "Scientific transparency")}>{t("Kısıtlar", "Limitations")}</CardTitle>
          <ul className="list-disc space-y-1.5 pl-5 text-sm text-amber-900 dark:text-amber-200">
            {v.caveats.map((c, i) => (
              <li key={i}>{tb(c)}</li>
            ))}
          </ul>
        </Card>
      </div>
    </div>
  );
}

function labelize(k: string, en: boolean): string {
  const map: Record<string, [string, string]> = {
    event: ["Olay", "Event"],
    landslide_count: ["Heyelan sayısı", "Landslide count"],
    peak_pga_g: ["Tepe PGA", "Peak PGA"],
    note: ["Not", "Note"],
  };
  return map[k]?.[en ? 1 : 0] ?? k;
}
