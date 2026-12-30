import { getLocale, getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { auth } from "@/app/lib/auth";
import { prisma } from "@/app/lib/prisma";
import { findUnpaidPackageOrder } from "@/app/lib/package-orders";
import { getAllPackages } from "@/app/lib/packages";
import { isUncensoredPackage } from "@/app/lib/uncensored";
import { PendingOrder } from "@/app/components/cancel-order";
import { PassArt } from "@/app/components/pass-art";
import { UncensoredNotice } from "@/app/components/uncensored-notice";
import { modelName } from "../beli-paket/package-options";

export const dynamic = "force-dynamic";

/** Lubang setengah lingkaran di garis sobek tiket. */
const notch = (edge: "0" | "100%") => ({
  mask: ["left", "right"].map((side) =>
    `radial-gradient(circle 9px at ${side} ${edge}, #0000 97%, #000) ${side} / 51% 100% no-repeat`).join(", "),
});

export default async function TokenPassPage() {
  const [packages, t, locale] = await Promise.all([getAllPackages(), getTranslations("BuyPackage"), getLocale()]);
  const userId = (await auth())?.user?.id;
  const unpaid = userId ? await findUnpaidPackageOrder(prisma, userId) : null;
  const passes = packages.filter((pkg) => pkg.concurrency && pkg.stock > 0).sort((a, b) => a.price - b.price);
  const rupiah = (value: number, digits = 0) => `Rp${value.toLocaleString(locale, { maximumFractionDigits: digits })}`;

  return (
    <div className="mx-auto max-w-[1088px] space-y-6 text-[#f7f7f8] tracking-[-0.015em] tabular-nums">
      <header>
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
          <h1 className="text-[24px] leading-tight font-semibold tracking-[-0.05em] sm:text-[30px]">{t("passTitle")}</h1>
          <Link href="/dashboard/packages" className="text-[13px] font-medium text-[#ffb380] underline-offset-4 hover:underline sm:text-sm">
            {t("myPackages")}
          </Link>
        </div>
        <p className="mt-1.5 max-w-[68ch] text-sm leading-relaxed text-[#adadb5]">{t("passSubtitle")}</p>
      </header>
      {unpaid && <PendingOrder orderId={unpaid.id} name={unpaid.package.name} />}

      {passes.length ? (
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,300px),1fr))] gap-5">
          {passes.map((pkg) => {
            const quota = pkg.tokenQuota >= 1_000_000n
              ? t("millions", { amount: (Number(pkg.tokenQuota) / 1_000_000).toLocaleString(locale, { maximumFractionDigits: 6 }) })
              : t("tokens", { amount: pkg.tokenQuota.toLocaleString(locale) });
            const models = pkg.allowedModels.map(modelName).join(", ") || t("allModelsGroup");
            const count = pkg.concurrency!;
            return (
              <li key={pkg.id} className="flex min-w-0 flex-col">
                <div style={notch("100%")} className="flex flex-1 flex-col rounded-t-[22px] bg-[#2b1230] pt-5 pb-5">
                  <div className="flex-1 px-5">
                    <div className="flex items-start justify-between gap-3">
                      <h2 title={pkg.allowedModels.join(", ") || undefined}
                        className="line-clamp-2 text-[15px] leading-snug font-medium text-[#f3cfc4] [overflow-wrap:anywhere]">{models}</h2>
                      {pkg.isPromo && <span className="shrink-0 rounded-md bg-[#ffdead] px-2 py-0.5 text-xs font-semibold text-[#2b1230]">{t("promoTag")}</span>}
                    </div>
                    <p className="mt-1 text-[30px] leading-tight font-semibold tracking-[-0.05em]">{quota}</p>
                    <p className="mt-1 text-[13px] text-[#cda9bf]">
                      {t("unitShort", { price: rupiah(pkg.price * 1_000_000 / Number(pkg.tokenQuota), 2) })}
                    </p>
                    {pkg.agentic && <p className="mt-1 text-[13px] font-semibold text-[#ffdead]">{t("usageAgentic")}</p>}
                  </div>
                  <div className="relative mt-5">
                    <PassArt count={count} label={t("passConcurrent", { count })} />
                    <p className="absolute right-5 bottom-0 text-[15px] font-medium text-[#ffe9d2]">
                      {pkg.durationDays === 1 ? t("periodDay") : t("period", { days: pkg.durationDays })}
                    </p>
                  </div>
                </div>
                <div style={notch("0")} className="rounded-b-[22px] bg-[#3a1a3f]">
                  <div className="mx-5 border-t-2 border-dashed border-white/20" />
                  <div className="flex min-h-[102px] items-center justify-between gap-3 px-5 py-4">
                    <div className="min-w-0">
                      <p className="text-2xl leading-tight font-semibold tracking-[-0.05em]">{rupiah(pkg.price)}</p>
                      {!!pkg.toksPrice && <p className="text-[13px] text-[#d8b9cc]">{t("orToks", { amount: pkg.toksPrice.toLocaleString(locale) })}</p>}
                      <p className={`text-[13px] ${pkg.stock <= 5 ? "font-semibold text-[#ffdead]" : "text-[#d8b9cc]"}`}>
                        {t("stockLeft", { stock: pkg.stock.toLocaleString(locale) })}
                      </p>
                    </div>
                    <Link href={`/checkout/${pkg.id}`} aria-label={`${t("passBuy")}: ${models}, ${quota}, ${count} ${t("passConcurrent", { count })}, ${rupiah(pkg.price)}`}
                      className="flex min-h-12 shrink-0 items-center rounded-[10px] bg-[#ffb380] px-6 text-[15px] font-semibold text-[#241307] transition hover:brightness-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white">
                      {t("passBuy")}
                    </Link>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="rounded-2xl bg-white/5 px-6 py-14 text-center">
          <h2 className="text-lg font-semibold">{t("passEmptyTitle")}</h2>
          <p className="mt-2 text-sm text-[#adadb5]">{t("passEmptyDesc")}</p>
        </div>
      )}

      {passes.some(isUncensoredPackage) && <UncensoredNotice />}
      <footer className="max-w-[80ch] text-xs leading-relaxed text-[#adadb5]">
        {t("footerNote")}{" "}{t("footerPaygQuestion")}{" "}
        <Link href="/dashboard/wallet" className="text-[#ffb380] underline underline-offset-2">{t("footerPaygLink")}</Link>
      </footer>
    </div>
  );
}
