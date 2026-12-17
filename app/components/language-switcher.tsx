"use client";

import { useLocale, useTranslations } from "next-intl";
import { usePathname, useRouter } from "@/i18n/navigation";
import { useTransition } from "react";
import type { AppLocale } from "@/i18n/routing";
import { LOCALE_COOKIE } from "@/i18n/locale";

export function LanguageSwitcher({ className = "", compact = false, light = false }: { className?: string; compact?: boolean; light?: boolean }) {
  const locale = useLocale() as AppLocale;
  const t = useTranslations("Common");
  const pathname = usePathname();
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  function switchTo(next: AppLocale) {
    if (next === locale || pending) return;
    document.cookie = `${LOCALE_COOKIE}=${next};path=/;max-age=${60 * 60 * 24 * 365};samesite=lax`;
    startTransition(() => {
      router.replace(pathname, { locale: next });
      router.refresh();
    });
  }

  if (compact) {
    return (
      <label className={`relative flex h-9 items-center gap-1.5 rounded-md text-xs font-medium focus-within:outline-2 ${light ? "text-[#555d70] hover:text-blue-700 focus-within:outline-blue-600" : "text-stone-300 hover:text-white focus-within:outline-[#ffae77]"} ${className}`}>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true" className="size-[18px]">
          <circle cx="12" cy="12" r="9.3" />
          <ellipse cx="12" cy="12" rx="4.1" ry="9.3" />
          <path d="M3 12h18" />
        </svg>
        <span aria-hidden="true" className={light ? "sm:hidden" : undefined}>{locale.toUpperCase()}</span>
        {light && <span aria-hidden="true" className="hidden sm:inline">{locale === "id" ? t("indonesian") : t("english")}</span>}
        <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className="size-3.5">
          <path d="m6 9 6 6 6-6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        <select
          aria-label={t("language")}
          value={locale}
          disabled={pending}
          onChange={(event) => switchTo(event.target.value as AppLocale)}
          className="absolute inset-0 size-full cursor-pointer opacity-0"
        >
          <option value="id">{t("indonesian")}</option>
          <option value="en">{t("english")}</option>
        </select>
      </label>
    );
  }

  return (
    <div
      className={`inline-flex items-center rounded-lg border border-white/10 bg-white/[0.02] p-0.5 text-[11px] font-semibold ${className}`}
      role="group"
      aria-label={t("language")}
    >
      <button
        type="button"
        disabled={pending}
        onClick={() => switchTo("id")}
        className={`rounded-md px-2 py-1 transition ${
          locale === "id"
            ? "bg-white/10 text-foreground"
            : "text-muted-foreground hover:text-foreground"
        }`}
      >
        ID
      </button>
      <button
        type="button"
        disabled={pending}
        onClick={() => switchTo("en")}
        className={`rounded-md px-2 py-1 transition ${
          locale === "en"
            ? "bg-white/10 text-foreground"
            : "text-muted-foreground hover:text-foreground"
        }`}
      >
        EN
      </button>
    </div>
  );
}
