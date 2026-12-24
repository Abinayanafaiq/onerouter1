import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { brandGroupsOf, PackageBrandIcon } from "@/app/components/package-brand-icon";
import { totalSlots, type UnlimitedOffer } from "@/app/lib/unlimited-offers";

const MAX_ROWS = 3;

/** Logo model berwarna putih supaya terbaca di baris gelap. */
function OfferIcon({ models }: { models: string[] }) {
  const [brand] = brandGroupsOf(models);
  if (!brand) return null;
  if (brand === "deepseek") {
    return <img src="/logos/deepseek-harness.svg" alt="" width="32" height="32" className="size-8 shrink-0" />;
  }
  return <PackageBrandIcon group={brand} className="size-8 shrink-0 brightness-0 invert" />;
}

/** Banner Overview: slot Unlimited yang bisa langsung dibeli. */
export async function UnlimitedSlots({ offers }: { offers: UnlimitedOffer[] }) {
  if (!offers.length) return null;
  const t = await getTranslations("UnlimitedSlots");
  const plan = await getTranslations("BuyPlan");

  return (
    <section aria-labelledby="unlimited-slots" className="@container animate-fade-up">
      <div className="overflow-hidden rounded-[20px] border border-white/10 bg-[#21161f] text-zinc-50 tabular-nums">
        {/* Makin sempit layarnya, makin tinggi gambarnya, supaya teks tetap berada di area langit. */}
        <div className="h-[calc(366px-11cqw)] bg-[url('/package-sunset.webp')] bg-cover bg-[position:28%_62%] px-5 py-6 text-[#2b1420] @min-[740px]:px-7">
          <h2 id="unlimited-slots" className="max-w-[460px] text-[34px] leading-[1.04] font-semibold tracking-[-0.05em] text-balance @min-[740px]:text-[38px]">
            {t("title", { count: totalSlots(offers) })}
          </h2>
          <p className="mt-2.5 max-w-[290px] text-[15px] leading-[1.4] font-medium">{t("body")}</p>
        </div>
        <ul className="divide-y divide-white/10">
          {offers.slice(0, MAX_ROWS).map(offer => {
            const title = offer.title ?? plan("modelCount", { count: offer.models.length });
            return (
              <li key={offer.id} className="flex flex-wrap items-center gap-x-5 gap-y-3.5 px-5 py-[18px] @min-[740px]:gap-x-7 @min-[740px]:pl-7">
                <div className="flex min-w-0 flex-[1_1_260px] items-center gap-3.5">
                  <OfferIcon models={offer.models} />
                  <div className="min-w-0">
                    <h3 className="text-base leading-snug font-semibold tracking-[-0.02em] [overflow-wrap:anywhere]">{title}</h3>
                    <p className="mt-0.5 text-[13px] text-[#c9b6bd]">
                      {t("concurrent", { count: offer.limit })} · {offer.days === 1 ? plan("oneDay") : plan("days", { days: offer.days })}
                    </p>
                  </div>
                </div>
                <div className="shrink-0 @min-[740px]:w-[142px]">
                  <p className="text-2xl leading-[1.1] font-semibold tracking-[-0.05em]">Rp{offer.price.toLocaleString("id-ID")}</p>
                  <p className="mt-1 text-[13px] font-medium text-[#ffb17d]">{plan("stock", { stock: offer.available })}</p>
                </div>
                <Link
                  href={"/checkout/" + offer.id}
                  aria-label={`${plan("buy")}: ${title}`}
                  className="ml-auto flex min-h-12 max-w-[168px] flex-[1_1_120px] items-center justify-center rounded-xl bg-[#ffb17d] px-4 text-[15px] font-semibold text-[#281709] transition hover:brightness-110 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#ffb17d]"
                >
                  {plan("buy")}
                </Link>
              </li>
            );
          })}
        </ul>
        {offers.length > 1 && (
          <Link
            href="/dashboard/beli-plan"
            className="flex min-h-12 items-center justify-center border-t border-white/10 px-5 text-sm font-medium text-[#ffb17d] transition-colors hover:bg-white/[0.05] focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-[#ffb17d]"
          >
            {t("all")}
          </Link>
        )}
      </div>
    </section>
  );
}
