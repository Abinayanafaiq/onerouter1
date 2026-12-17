import { getLocale, getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { getAllPackages, type PackageDef } from "@/app/lib/packages";
import { brandGroupOf, PackageBrandIcon } from "@/app/components/package-brand-icon";
import { UncensoredNotice } from "@/app/components/uncensored-notice";
import { isUncensoredPackage } from "@/app/lib/uncensored";
import { packageModelTitle, packageOptions } from "./package-options";
import PackagePicker from "./package-picker";

const families = {
  general: "", glm: "GLM", kimi: "Kimi", deepseek: "DeepSeek", gemini: "Gemini",
  qwen: "Qwen", minimax: "MiniMax", claude: "Claude", uncensored: "Uncensored", other: "",
};

function familyOf(pkg: PackageDef) {
  if (isUncensoredPackage(pkg)) return "uncensored";
  if (!pkg.allowedModels.length) return "general";
  const [first, ...rest] = pkg.allowedModels.map(brandGroupOf);
  return first && rest.every((brand) => brand === first) ? first : "other";
}

type CatalogText = Awaited<ReturnType<typeof getTranslations<"BuyPackage">>>;
type Option = ReturnType<typeof packageOptions>[number][number];

function OfferCard({ option, sunset, locale, t }: {
  option: Option;
  sunset: boolean;
  locale: string;
  t: CatalogText;
}) {
  const { pkg, features, perMillion, lowestPrice, savings } = option;
  const quota = pkg.tokenQuota >= 1_000_000n
    ? t("millions", { amount: (Number(pkg.tokenQuota) / 1_000_000).toLocaleString(locale, { maximumFractionDigits: 6 }) })
    : t("tokens", { amount: pkg.tokenQuota.toLocaleString(locale) });
  const price = `Rp${pkg.price.toLocaleString(locale)}`;
  const name = pkg.name.trim();
  const showName = name && !pkg.allowedModels.some((model) =>
    [model, packageModelTitle(model)].some((label) => label.toLowerCase() === name.toLowerCase()),
  );

  return (
    <article className="@container flex min-w-0 flex-col overflow-hidden rounded-[17px] bg-[#18181b] ring-1 ring-white/10">
      <div className={`min-h-[clamp(118px,32cqw,185px)] bg-cover bg-center px-[5.2%] pt-[4.7%] pb-12 ${sunset
        ? "bg-[#ffcfac] bg-[url('/package-sunset.webp')] text-[#3c1e16]"
        : "bg-[#c6dbff] bg-[url('/package-dawn.webp')] text-[#101c40]"}`}>
        <h3 className="text-[clamp(25px,7.4cqw,36px)] [overflow-wrap:anywhere] leading-[1.15] font-[680] tracking-[-0.055em]">
          {quota}
        </h3>
        {perMillion !== null && (
          <p className="mt-1 text-xs font-medium @min-[415px]:text-sm">
            {t("unitCost", { price: perMillion.toLocaleString(locale, { maximumFractionDigits: 2 }) })}
          </p>
        )}
      </div>
      <div className="flex flex-1 flex-col px-[5.2%] py-[4.5%]">
        <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
          <strong className="text-[clamp(24px,6.6cqw,29px)] leading-tight font-[630] tracking-[-0.05em]">{price}</strong>
          {pkg.toksPrice != null && pkg.toksPrice > 0 && (
            <span className="text-[13px] text-[#b6b6bf]">{t("orToks", { amount: pkg.toksPrice.toLocaleString(locale) })}</span>
          )}
        </div>
        {(showName || pkg.isPromo || pkg.highlight) && (
          <div className="mt-2 flex flex-wrap items-center gap-2 text-sm font-medium">
            {showName && <span className="[overflow-wrap:anywhere]">{name}</span>}
            {pkg.isPromo ? <span className="text-xs text-rose-300">{t("promoBadge")}</span>
              : pkg.highlight && <span className="text-xs text-orange-200">{t("bestValue")}</span>}
          </div>
        )}
        {features.length > 0 && (
          <ul className="mt-3 space-y-1 text-[13px] text-[#c5c5cd]">
            {features.map((feature) => <li key={feature}>{feature}</li>)}
          </ul>
        )}
        {pkg.isPromo && <p className="mt-3 text-xs leading-relaxed text-rose-200">{t("promoNoRenew")}</p>}
        <div className="mt-auto pt-3 @min-[415px]:pt-4">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-xs @min-[415px]:mb-5 @min-[415px]:border-t-[1px] @min-[415px]:border-white/10 @min-[415px]:pt-4 @min-[415px]:text-[13px]">
            <span className={`inline-flex items-center gap-1.5 ${pkg.stock <= 5 ? "text-amber-200" : "text-[#d0d0d6]"}`}>
              <span className={`size-1.5 rounded-full ${pkg.stock <= 5 ? "bg-amber-300" : "bg-[#62debc]"}`} />
              {t("stockLeft", { stock: pkg.stock.toLocaleString(locale) })}
            </span>
            {savings > 0 ? (
              <span className="inline-flex items-center gap-1 font-medium text-[#62debc]">
                <svg className="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden>
                  <path d="M4 7l6 6 4-4 7 7 M15 16h6v-6" />
                </svg>
                {t("savings", { percent: savings })}
              </span>
            ) : lowestPrice && <span className="text-[#adadb5]">{t("lowestPrice")}</span>}
          </div>
          <Link
            href={`/checkout/${pkg.id}`}
            aria-label={`${t("selectPackage")} — ${name}, ${quota}, ${price}`}
            className={`flex min-h-11 justify-center items-center rounded-[9px] px-3 text-sm font-semibold transition hover:brightness-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white ${sunset
              ? "bg-[#ffb380] text-[#241307]" : "bg-[#acc9ff] text-[#0f2140]"}`}
          >
            {t("selectPackage")}
          </Link>
        </div>
      </div>
    </article>
  );
}

function OfferGroup({ options, uncensored, t, locale }: {
  options: Option[];
  uncensored: boolean;
  t: CatalogText;
  locale: string;
}) {
  const { allowedModels, durationDays } = options[0].pkg;
  const model = allowedModels.length === 1 ? allowedModels[0] : null;
  const title = model ? packageModelTitle(model)
    : allowedModels.length ? allowedModels.join(", ") : t("allModelsGroup");
  const brand = model && brandGroupOf(model);
  return (
    <section className="@container">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 sm:mb-5">
        <div className="flex min-w-0 flex-wrap items-center gap-2.5">
          <h2 title={model ?? undefined} className="flex min-w-0 items-center gap-2 text-[17px] leading-tight font-semibold tracking-[-0.035em] sm:text-xl">
            {brand && <PackageBrandIcon group={brand} className="size-7 shrink-0 sm:size-9" />}
            <span className="[overflow-wrap:anywhere]">{title}</span>
          </h2>
          {uncensored && (
            <span className="inline-flex items-center gap-1 rounded-md bg-[#ff9a82]/15 px-2 py-1 text-xs font-medium text-[#ffc1af]">
              <PackageBrandIcon group="uncensored" className="size-3.5" /> Uncensored
            </span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs text-[#b6b6bf] sm:text-[13px]">
          <svg className="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden>
            <circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" />
          </svg>
          {durationDays === 1 ? t("oneDay") : t("duration", { days: durationDays })}
          <span className="size-1 rounded-full bg-zinc-600" />
          {t("tokenInOut")}
        </div>
      </div>
      <div className={`grid gap-5 @min-[660px]:grid-cols-2 ${options.length === 3 ? "@min-[1020px]:grid-cols-3" : ""}`}>
        {options.map((option, i) => (
          <OfferCard key={option.pkg.id} option={option} sunset={i % 2 === 1} t={t} locale={locale} />
        ))}
      </div>
    </section>
  );
}

export async function PackageCatalog({ promoOnly = false }: { promoOnly?: boolean }) {
  const [packages, t, locale] = await Promise.all([getAllPackages(), getTranslations("BuyPackage"), getLocale()]);
  const grouped = new Map<string, PackageDef[]>();
  for (const pkg of [...packages].sort((a, b) => a.price - b.price)) {
    if (pkg.stock <= 0 || (promoOnly && !pkg.isPromo)) continue;
    const key = familyOf(pkg);
    const items = grouped.get(key) ?? [];
    items.push(pkg);
    grouped.set(key, items);
  }

  const groups = Object.entries(families).flatMap(([key, label]) => {
    const items = grouped.get(key);
    if (!items) return [];
    const title = label || t(key === "general" ? "allModelsGroup" : "otherModelsGroup");
    return [{
      key, title, content: (
        <div className="space-y-8">
          {packageOptions(items).map((options) => (
            <OfferGroup key={options[0].pkg.id} options={options} uncensored={key === "uncensored"} t={t} locale={locale} />
          ))}
          <div className="flex flex-wrap items-start justify-between gap-4 text-[13px] text-[#b6b6bf]">
            <span className="flex items-center gap-2">
              <svg className="size-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden>
                <path d="M12 2 3 7v10l9 5 9-5V7L12 2 M3 7l9 5 9-5 M12 12v10" />
              </svg>
              {t("balanceNote")}
            </span>
            {key === "uncensored" && (
              <details className="group min-w-0">
                <summary className="flex cursor-pointer list-none items-center gap-2 font-medium text-zinc-300 hover:text-white">
                  <PackageBrandIcon group="uncensored" className="size-4" />
                  {t("policy")}
                  <svg className="size-4 group-open:rotate-180" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
                    <path d="m6 9 6 6 6-6" />
                  </svg>
                </summary>
                <UncensoredNotice className="mt-3" />
              </details>
            )}
          </div>
        </div>
      ),
    }];
  });

  return (
    <div className="mx-auto max-w-[1088px] space-y-7 text-[#f7f7f8] tracking-[-0.015em]">
      <header>
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
          <h1 className="text-[24px] leading-tight font-semibold tracking-[-0.05em] sm:text-[30px]">
            {t(promoOnly ? "promoTitle" : "title")}
          </h1>
          <Link href="/dashboard/packages" className="text-[13px] font-medium text-[#ffb380] underline-offset-4 hover:underline sm:text-sm">
            {t("myPackages")}
          </Link>
        </div>
        <p className="mt-1.5 text-sm text-[#adadb5]">{t(promoOnly ? "promoSubtitle" : "subtitle")}</p>
      </header>
      {groups.length ? <PackagePicker groups={groups} /> : (
        <div className="rounded-2xl bg-white/5 px-6 py-14 text-center">
          <h2 className="text-lg font-semibold">{t(promoOnly ? "promoEmptyTitle" : "emptyTitle")}</h2>
          <p className="mt-2 text-sm text-[#adadb5]">{t(promoOnly ? "promoEmptyDesc" : "emptyDesc")}</p>
        </div>
      )}
      <footer className="text-xs leading-relaxed text-[#adadb5]">
        {t("footerNote")}{" "}{t("footerPaygQuestion")}{" "}
        <Link href="/dashboard/wallet" className="text-[#ffb380] underline underline-offset-2">{t("footerPaygLink")}</Link>
      </footer>
    </div>
  );
}
