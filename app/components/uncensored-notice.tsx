import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";

/** Peringatan singkat kebijakan model uncensored, dengan tautan ke /terms#uncensored. */
export async function UncensoredNotice({ className = "" }: { className?: string }) {
  const t = await getTranslations("Terms");
  return (
    <div role="note" className={`flex gap-3 rounded-xl border border-red-400/25 bg-red-400/[0.06] px-4 py-3 ${className}`}>
      <svg viewBox="0 0 24 24" fill="none" className="mt-0.5 h-4 w-4 shrink-0 text-red-300" aria-hidden="true">
        <path d="M12 9v4m0 4h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <div className="text-xs leading-relaxed text-muted-foreground">
        <p className="font-semibold text-red-200">{t("uncNoticeTitle")}</p>
        <p className="mt-1">
          {t.rich("uncNotice", {
            link: (chunks) => (
              <Link href="/terms#uncensored" className="text-foreground underline underline-offset-2 hover:text-accent">
                {chunks}
              </Link>
            ),
          })}
        </p>
      </div>
    </div>
  );
}
