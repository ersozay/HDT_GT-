import { NavLink } from "react-router-dom";
import ThemeToggle from "./ThemeToggle";
import { useLang } from "../i18n";

const links = [
  { to: "/", label: "Genel Bakış", en: "Overview", end: true },
  { to: "/predictor", label: "Tahmin", en: "Predictor" },
  { to: "/critical-pga", label: "Kritik PGA", en: "Critical PGA" },
  { to: "/map", label: "Harita", en: "Map" },
  { to: "/classes", label: "Sınıflandırma", en: "Classification" },
  { to: "/methodology", label: "Yöntem", en: "Methodology" },
  { to: "/validation", label: "Doğrulama", en: "Validation" },
  { to: "/results", label: "Sonuçlar", en: "Results" },
];

function LangToggle() {
  const { lang, setLang, t } = useLang();
  return (
    <div role="group" aria-label={t("Dil", "Language")} className="flex rounded-lg border border-slate-200 p-0.5 text-xs font-semibold dark:border-slate-700">
      {(["tr", "en"] as const).map((l) => (
        <button key={l} onClick={() => setLang(l)} aria-pressed={lang === l}
          className={`rounded-md px-2 py-1.5 transition ${lang === l ? "bg-brand-600 text-white" : "text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"}`}>
          {l.toUpperCase()}
        </button>
      ))}
    </div>
  );
}

export default function Navbar() {
  const { t } = useLang();
  return (
    <header className="sticky top-0 z-[1000] border-b border-slate-200 bg-white/80 backdrop-blur dark:border-slate-800 dark:bg-slate-950/80">
      <div className="mx-auto flex max-w-7xl items-center gap-4 px-4 py-3">
        <div className="flex items-center gap-2.5">
          <div className="grid h-9 w-9 place-items-center rounded-xl bg-brand-600 text-white shadow-sm">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M3 20h18L14 6l-4 7-3-4-4 11z" />
            </svg>
          </div>
          <div className="leading-tight">
            <div className="text-sm font-bold tracking-tight text-slate-900 dark:text-white">
              {t("Heyelan Dijital Twin", "Landslide Digital Twin")}
            </div>
            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              {t("Kahramanmaraş · 6 Şubat 2023", "Kahramanmaraş · 6 February 2023")}
            </div>
          </div>
        </div>

        <nav className="ml-auto hidden items-center gap-1 md:flex">
          {links.map((l) => (
            <NavLink
              key={l.to}
              to={l.to}
              end={l.end}
              className={({ isActive }) =>
                `nav-link ${isActive ? "nav-link-active" : ""}`
              }
            >
              {t(l.label, l.en)}
            </NavLink>
          ))}
        </nav>

        <div className="ml-auto flex items-center gap-2 md:ml-2">
          <LangToggle />
          <ThemeToggle />
        </div>
      </div>

      {/* mobil menü */}
      <nav className="flex items-center gap-1 overflow-x-auto border-t border-slate-100 px-4 py-2 md:hidden dark:border-slate-800">
        {links.map((l) => (
          <NavLink
            key={l.to}
            to={l.to}
            end={l.end}
            className={({ isActive }) =>
              `nav-link whitespace-nowrap ${isActive ? "nav-link-active" : ""}`
            }
          >
            {t(l.label, l.en)}
          </NavLink>
        ))}
      </nav>
    </header>
  );
}
