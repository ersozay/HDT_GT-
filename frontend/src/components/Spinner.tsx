import { useLang } from "../i18n";

export default function Spinner({ label }: { label?: string }) {
  const { t } = useLang();
  return (
    <div className="flex items-center gap-2 text-sm text-slate-500 dark:text-slate-400">
      <svg className="h-4 w-4 animate-spin" viewBox="0 0 24 24" fill="none">
        <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" className="opacity-25" />
        <path d="M12 2a10 10 0 0 1 10 10" stroke="currentColor" strokeWidth="4" strokeLinecap="round" />
      </svg>
      {label ?? t("Yükleniyor…", "Loading…")}
    </div>
  );
}
