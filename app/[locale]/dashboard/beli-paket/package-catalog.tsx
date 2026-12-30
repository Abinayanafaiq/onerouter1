import { getLocale, getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { auth } from "@/app/lib/auth";
import { prisma } from "@/app/lib/prisma";
import { findUnpaidPackageOrder } from "@/app/lib/package-orders";
import { getAllPackages, type PackageDef } from "@/app/lib/packages";
import { PendingOrder } from "@/app/components/cancel-order";
import { brandGroupOf, brandGroupsOf, PackageBrandIcon } from "@/app/components/package-brand-icon";
import { UncensoredNotice } from "@/app/components/uncensored-notice";
import { isUncensoredPackage } from "@/app/lib/uncensored";
import { modelName, packageModels } from "./package-options";
import PackagePicker, { type PackageChoice } from "./package-picker";

const families = {
  pass: "Token Pass",
  general: "", glm: "GLM", kimi: "Kimi", deepseek: "DeepSeek", gemini: "Gemini",
  qwen: "Qwen", minimax: "MiniMax", claude: "Claude", uncensored: "Uncensored", other: "",
};

function familyOf(pkg: PackageDef) {
  if (isUncensoredPackage(pkg)) return "uncensored";
  if (pkg.concurrency) return "pass";
  if (!pkg.allowedModels.length) return "general";
  const [first, ...rest] = pkg.allowedModels.map(brandGroupOf);
  return first && rest.every((brand) => brand === first) ? first : "other";
}

const plain = (text: string) => text.toLowerCase().replace(/[^a-z0-9]/g, "");

export async function PackageCatalog({ promoOnly = false }: { promoOnly?: boolean }) {
  const [packages, t, locale] = await Promise.all([getAllPackages(), getTranslations("BuyPackage"), getLocale()]);
  const userId = (await auth())?.user?.id;
  const unpaid = userId ? await findUnpaidPackageOrder(prisma, userId) : null;
  const rupiah = (value: number, digits = 0) => `Rp${value.toLocaleString(locale, { maximumFractionDigits: digits })}`;
  const grouped = new Map<string, PackageDef[]>();
  for (const pkg of [...packages].sort((a, b) => a.price - b.price)) {
    if (pkg.stock <= 0 || (promoOnly && !pkg.isPromo)) continue;
    const key = familyOf(pkg);
    const items = grouped.get(key) ?? [];
    items.push(pkg);
    grouped.set(key, items);
  }

  // Semua teks diformat di server, jadi client component hanya menerima data biasa (tanpa bigint).
  function toChoice({ pkg, perMillion, lowestUnit }: ReturnType<typeof packageModels>[number]["options"][number]): PackageChoice {
    const name = pkg.name.trim();
    const repeatsModel = pkg.allowedModels.some((id) => [id, modelName(id)].some((label) => plain(label) === plain(name)));
    return {
      id: pkg.id,
      name: repeatsModel ? "" : name,
      quota: pkg.tokenQuota >= 1_000_000n
        ? t("millions", { amount: (Number(pkg.tokenQuota) / 1_000_000).toLocaleString(locale, { maximumFractionDigits: 6 }) })
        : t("tokens", { amount: pkg.tokenQuota.toLocaleString(locale) }),
      price: rupiah(pkg.price),
      toks: pkg.toksPrice ? t("orToks", { amount: pkg.toksPrice.toLocaleString(locale) }) : "",
      unit: perMillion === null ? "" : t("unitShort", { price: rupiah(perMillion, 2) }),
      unitPrice: perMillion === null ? "" : rupiah(perMillion, 2),
      period: pkg.durationDays === 1 ? t("periodDay") : t("period", { days: pkg.durationDays }),
      stock: pkg.stock,
      stockLabel: pkg.stock.toLocaleString(locale),
      stockLeft: t("stockLeft", { stock: pkg.stock.toLocaleString(locale) }),
      lowestUnit,
      promo: pkg.isPromo,
      // enrich() menaruh kuota, masa aktif, lalu batasan model di urutan awal.
      // Batas Token Pass dan tanda agentic (baris berikutnya) sudah tampil sendiri.
      features: pkg.features.slice((pkg.allowedModels.length ? 3 : 2) + (pkg.concurrency ? 1 : 0) + (pkg.agentic ? 1 : 0)),
      concurrency: pkg.concurrency ?? 0,
      agentic: !!pkg.agentic,
    };
  }

  const categories = Object.entries(families).flatMap(([key, label]) => {
    const items = grouped.get(key);
    if (!items) return [];
    return [{
      key,
      title: label || t(key === "general" ? "allModelsGroup" : "otherModelsGroup"),
      models: packageModels(items).map(({ key: modelKey, allowedModels, options }) => {
        const brands = brandGroupsOf(allowedModels);
        return {
          key: modelKey,
          title: allowedModels.map(modelName).join(", ") || t("allModelsGroup"),
          modelIds: allowedModels,
          brand: brands.length === 1 ? brands[0] : null,
          from: rupiah(options[0].pkg.price),
          options: options.map(toChoice),
        };
      }),
      policy: key === "uncensored" ? (
        <details className="group text-[13px]">
          <summary className="flex min-h-11 w-fit cursor-pointer list-none items-center gap-2 font-medium text-zinc-300 hover:text-white [&::-webkit-details-marker]:hidden">
            <PackageBrandIcon group="uncensored" className="size-4" />
            {t("policy")}
            <svg className="size-4 group-open:rotate-180" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
              <path d="m6 9 6 6 6-6" />
            </svg>
          </summary>
          <UncensoredNotice className="mt-1" />
        </details>
      ) : undefined,
    }];
  });

  return (
    <div className="mx-auto max-w-[1088px] space-y-5 text-[#f7f7f8] tracking-[-0.015em] tabular-nums">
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
      {unpaid && <PendingOrder orderId={unpaid.id} name={unpaid.package.name} />}
      {categories.length ? <PackagePicker categories={categories} /> : (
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
