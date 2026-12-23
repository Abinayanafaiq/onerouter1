import { getLocale, getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { totalSlots, type UnlimitedOffer } from "@/app/lib/unlimited-offers";

const MAX_ROWS = 3;

/** Banner Overview: slot Unlimited yang bisa langsung dibeli. */
export async function UnlimitedSlots({ offers }: { offers: UnlimitedOffer[] }) {
  if (!offers.length) return null;
  const t = await getTranslations("UnlimitedSlots");
  const plan = await getTranslations("BuyPlan");
  const locale = await getLocale();
  const total = totalSlots(offers);

  return (
    <section aria-labelledby="unlimited-slots" className="@container animate-fade-up">
      <div className="grid overflow-hidden rounded-2xl border border-white/10 bg-[#1a1a1e] text-zinc-100 tabular-nums @min-[740px]:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        <div className="flex min-h-[208px] flex-col items-start bg-[url('/package-sunset.webp')] bg-[length:auto_138%] bg-[position:66%_0] p-5 text-[#2b1420] @min-[740px]:min-h-[264px] @min-[740px]:p-7">
          <h2 id="unlimited-slots" className="max-w-[13ch] text-[28px] leading-[1.08] font-semibold tracking-[-0.045em] text-balance @min-[740px]:text-[34px]">
            {t("title", { count: total })}
          </h2>
          <p className="mt-2.5 max-w-[31ch] text-sm leading-snug font-medium">{t("body")}</p>
        </div>
        <div className="flex min-w-0 flex-col justify-center p-2 @min-[740px]:p-4">
          <ul className="divide-y divide-white/10">
            {offers.slice(0, MAX_ROWS).map(offer => (
              <li key={offer.id}>
                <Link
                  href={"/checkout/" + offer.id}
                  className="group flex items-center gap-3 rounded-xl px-3 py-3.5 transition-colors hover:bg-white/[0.05] focus-visible:outline-2 focus-visible:outline-[#ffb17d]"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block text-[15px] font-semibold tracking-tight [overflow-wrap:anywhere]">
                      {offer.title ?? plan("modelCount", { count: offer.models.length })}
                    </span>
                    <span className="mt-0.5 block text-xs leading-relaxed text-zinc-400">
                      {t("concurrent", { count: offer.limit })} · {offer.days === 1 ? plan("oneDay") : plan("days", { days: offer.days })}
                    </span>
                  </span>
                  <span className="shrink-0 text-right">
                    <span className="block text-base font-semibold tracking-[-0.035em]">Rp{offer.price.toLocaleString("id-ID")}</span>
                    <span className="mt-0.5 block text-xs font-medium text-[#ffb17d]">{plan("stock", { stock: offer.available })}</span>
                  </span>
                  <svg viewBox="0 0 24 24" fill="none" aria-hidden className="size-4 shrink-0 text-zinc-500 transition group-hover:translate-x-0.5 group-hover:text-white">
                    <path d="m9 6 6 6-6 6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </Link>
              </li>
            ))}
          </ul>
          <Link
            href="/dashboard/beli-plan"
            className="mx-3 mt-2 mb-3 flex min-h-11 items-center justify-center rounded-[10px] bg-[#ffb17d] px-4 text-sm font-semibold text-[#281709] hover:brightness-110 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#ffb17d]"
          >
            {t("all")}
          </Link>
        </div>
      </div>
    </section>
  );
}
