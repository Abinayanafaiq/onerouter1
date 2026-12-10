import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";

export default async function BuyPlanPage() {
  const t = await getTranslations("BuyPlan");

  return (
    <div className="mx-auto max-w-3xl space-y-8">
      <header className="animate-fade-up">
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{t("title")}</h1>
        <p className="mt-1.5 text-sm text-muted-foreground">{t("subtitle")}</p>
      </header>

      <section className="glass animate-fade-up-delay-1 rounded-2xl px-6 py-14 text-center">
        <span className="mx-auto grid h-14 w-14 place-items-center rounded-2xl border border-accent/30 bg-accent/10 text-accent shadow-[0_0_24px_var(--accent-glow)]">
          <svg viewBox="0 0 24 24" fill="none" className="h-6 w-6">
            <path d="M12 7v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </span>
        <span className="mt-5 inline-flex items-center gap-1.5 rounded-full border border-accent/30 bg-accent/10 px-2.5 py-0.5 text-[11px] font-medium text-accent">
          <span className="h-1.5 w-1.5 rounded-full bg-accent" />
          {t("badge")}
        </span>
        <h2 className="mt-3 text-xl font-semibold tracking-tight sm:text-2xl">{t("comingSoon")}</h2>
        <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">{t("description")}</p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <Link
            href="/dashboard/beli-paket"
            className="rounded-lg bg-accent px-4 py-2 text-xs font-semibold text-black transition hover:opacity-90"
          >
            {t("ctaPackages")}
          </Link>
          <Link
            href="/dashboard/pengumuman"
            className="rounded-lg border border-white/10 bg-white/[0.03] px-4 py-2 text-xs font-medium text-muted-foreground transition hover:text-foreground"
          >
            {t("ctaAnnouncements")}
          </Link>
        </div>
      </section>
    </div>
  );
}
