import { PackageTabs, PackageKey, ManagePackage } from "./package-controls";
import { packageHeading, packageStatus, quotaLeft } from "./package-display";
import { auth } from "@/app/lib/auth";
import { prisma } from "@/app/lib/prisma";
import { packageKeyHasValue } from "@/app/lib/api-keys";
import { planLimits } from "@/app/lib/plan-settings";
import { getEnabledPackageModels } from "@/app/lib/package-models";
import { PackageBrandIcon, brandGroupOf, brandGroupsOf } from "@/app/components/package-brand-icon";
import { CopyButton, Icon } from "@/app/components/model-controls";
import { RegeneratePackageKey } from "./regenerate-package-key";
import { CleanupPackagesButton, DeletePackageButton } from "./delete-package";
import { Link } from "@/i18n/navigation";
import { getLocale, getTranslations } from "next-intl/server";

export const dynamic = "force-dynamic";

const PACKAGE_BASE_URL = "https://9inference.cloud/v1/package";

type TFunc = (key: string, values?: Record<string, string | number>) => string;

function formatDate(value: Date | null, locale: string, t: TFunc): string {
  if (!value) return t("notLimited");
  return value.toLocaleString(locale, { dateStyle: "medium", timeStyle: "short" });
}

function remainingTime(expiresAt: Date | null, now: Date, t: TFunc): string {
  if (!expiresAt) return t("noExpiry");
  const milliseconds = expiresAt.getTime() - now.getTime();
  if (milliseconds <= 0) return t("expired");
  const hours = Math.floor(milliseconds / 3_600_000);
  if (hours >= 24) return t("daysRemaining", { days: Math.floor(hours / 24) });
  const minutes = Math.floor((milliseconds % 3_600_000) / 60_000);
  if (hours > 0 && !minutes) return t("hoursRemaining", { hours });
  return hours > 0
    ? t("remainingHoursMinutes", { hours, minutes })
    : t("remainingMinutes", { minutes: Math.max(1, minutes) });
}

function orderStatus(status: string, t: TFunc) {
  const styles: Record<string, { label: string; cls: string }> = {
    APPROVED: { label: t("orderApproved"), cls: "bg-emerald-400/10 text-emerald-300" },
    PENDING: { label: t("orderPending"), cls: "bg-amber-400/10 text-amber-300" },
    REJECTED: { label: t("orderRejected"), cls: "bg-red-400/10 text-red-300" },
    CANCELLED: { label: t("orderCancelled"), cls: "bg-white/[0.05] text-muted-foreground" },
  };
  return styles[status] ?? { label: status, cls: "bg-white/[0.05] text-muted-foreground" };
}

export default async function PackagesPage() {
  const session = await auth();
  const userId = (session?.user as { id?: string })?.id;
  if (!userId) return null;

  const t = await getTranslations("MyPackages");
  const tInvoice = await getTranslations("Invoice");
  const locale = await getLocale();

  const [keys, orders, packageModels] = await Promise.all([
    prisma.apiKey.findMany({
      where: { userId, billingMode: "TOKEN_PACKAGE", deletedAt: null },
      orderBy: { createdAt: "desc" },
      include: {
        // Order pertama yang menerbitkan key ini = paket asal (untuk renew).
        orders: {
          orderBy: { createdAt: "asc" },
          take: 1,
          select: { packageId: true, package: { select: { allowedModels: true } } },
        },
      },
    }),
    prisma.order.findMany({
      where: {
        userId,
        OR: [
          { productTypeSnapshot: "TOKEN_PACKAGE" },
          { package: { productType: "TOKEN_PACKAGE" } },
        ],
      },
      include: { package: true },
      orderBy: { createdAt: "desc" },
      take: 20,
    }),
    getEnabledPackageModels(),
  ]);

  // Paket yang masih bisa di-renew (aktif & bertipe TOKEN_PACKAGE), dipetakan
  // per id untuk tombol Renew pada setiap kartu key.
  const sourcePackageIds = [
    ...new Set(
      keys
        .map((key) => key.orders[0]?.packageId)
        .filter((id): id is string => Boolean(id)),
    ),
  ];
  const [renewablePackages, passLimits] = await Promise.all([
    sourcePackageIds.length
      ? prisma.package.findMany({
          where: { id: { in: sourcePackageIds }, isActive: true, productType: "TOKEN_PACKAGE" },
          select: { id: true, price: true, isPromo: true },
        })
      : [],
    planLimits(sourcePackageIds),
  ]);
  const renewableById = new Map(renewablePackages.map((p) => [p.id, p]));

  const now = new Date();
  const activeKeys: typeof keys = [];
  const inactiveKeys: typeof keys = [];
  for (const key of keys) {
    if (packageStatus(key, now) === "statusActive") activeKeys.push(key);
    else inactiveKeys.push(key);
  }
  const deletableCount = inactiveKeys.filter((key) => !packageKeyHasValue(key, now)).length;
  const totalRemaining = activeKeys.reduce((sum, key) => sum + quotaLeft(key).remaining, 0n);

  function compactTokens(value: bigint) {
    return value >= 1_000_000n && value % 100_000n === 0n
      ? t("millions", { value: (Number(value) / 1_000_000).toLocaleString(locale) })
      : value.toLocaleString(locale);
  }

  function renderPackage(key: typeof keys[number], index: number) {
    const status = packageStatus(key, now);
    const live = status === "statusActive";
    const expired = key.expiresAt !== null && key.expiresAt <= now;
    const { remaining, percent } = quotaLeft(key);
    const source = key.orders[0];
    const renewal = source ? renewableById.get(source.packageId) : undefined;
    const concurrency = source && passLimits.get(source.packageId);
    const models = key.allowedModels.length ? key.allowedModels : source?.package?.allowedModels ?? [];
    const brands = brandGroupsOf(models);
    const name = key.name || key.label || "";
    const heading = packageHeading(name, models);
    const title = heading.title || t("defaultKeyName");
    const subtitle = heading.subtitle || (models.length ? t("modelsCountShort", { count: models.length }) : t("modelAccessAll"));
    const masked = `sk_••••••${key.last4 || key.key?.slice(-4) || "••••"}`;
    const sunset = index % 2 !== 0;
    const keyControl = key.key && !expired
      ? <PackageKey key={masked} secret={key.key} masked={masked} />
      : <code className="text-xs text-zinc-400">{masked}</code>;
    const manage = (
      <ManagePackage name={`${title} · ${masked}`}>
        <p className="text-base font-semibold [overflow-wrap:anywhere]">{title} {heading.subtitle}</p>
        <p className="mt-1 text-xs text-zinc-400">{t(status)} · {masked}</p>
        <div className="mt-4 rounded-xl bg-black/20 p-3">
          <p className="mb-1 text-xs text-zinc-400">{t("modelAccessLabel")}</p>
          {models.length ? models.map((model) => (
            <div key={model} className="flex items-center justify-between gap-2">
              <code className="text-xs break-all">{model}</code>
              <CopyButton value={model} label={t("copyModel")} />
            </div>
          )) : <span className="text-sm">{t("modelAccessAll")}</span>}
        </div>
        <dl className="my-3 divide-y divide-white/5">
          <Info label={t("quotaRemaining")} value={remaining.toLocaleString(locale)} />
          <Info label={t("thQuota")} value={key.tokenQuota.toLocaleString(locale)} />
          <Info label={t("tokensUsed")} value={key.tokenUsed.toLocaleString(locale)} />
          {concurrency && <Info label={t("concurrency")} value={concurrency.toLocaleString(locale)} />}
          <Info label={t("totalRequests")} value={key.requestCount.toLocaleString(locale)} />
          <Info label={t("lastUsed")} value={key.lastUsedAt ? formatDate(key.lastUsedAt, locale, t) : t("neverUsed")} />
          <Info label={t("activeUntil")} value={formatDate(key.expiresAt, locale, t)} />
        </dl>
        {!key.key ? (
          <RegeneratePackageKey keyId={key.id} maskedKey={masked} />
        ) : !live && keyControl}
        {renewal && !renewal.isPromo && (
          <div className="mt-5">
            <Link href={`/checkout/${renewal.id}?renew=${key.id}`}
              className="flex min-h-11 items-center justify-center rounded-lg bg-[#ffb380] px-3 text-center text-sm font-semibold text-[#251509] hover:brightness-110">
              {t("renewButton")} · Rp{renewal.price.toLocaleString(locale)}
            </Link>
            <p className="mt-3 text-xs leading-relaxed text-zinc-300">{t("renewNote")}</p>
          </div>
        )}
        {!packageKeyHasValue(key, now) && (
          <div className="mt-4 flex items-center justify-between gap-3 border-t-[1px] border-white/10 pt-3 text-xs text-rose-300">
            {t("deleteButton")}
            <DeletePackageButton keyId={key.id} name={name || title} />
          </div>
        )}
      </ManagePackage>
    );

    if (!live) {
      return (
        <div key={key.id} className="flex flex-wrap items-center gap-3 py-4 [--package-color:#d4d4d8]">
          <div className="min-w-0 flex-1 basis-40">
            <h3 className="text-sm font-medium [overflow-wrap:anywhere]">{title} {heading.subtitle}</h3>
            <p className="mt-1 text-xs text-zinc-400">{t(status)} · {masked}</p>
          </div>
          {manage}
        </div>
      );
    }

    return (
      <article key={key.id} className={`@container min-w-0 rounded-[18px] bg-[#18181b] ring-1 ring-white/10 ${sunset ? "[--package-color:#ffb380]" : "[--package-color:#accbff]"}`}>
        <div className={`flex min-h-[clamp(110px,27cqw,150px)] items-start justify-between gap-2 rounded-t-[18px] bg-cover bg-position-[center_55%] px-[5%] pt-[4.4%] pb-10 ${sunset
          ? "bg-[#ffcfac] bg-[url('/package-sunset.webp')] text-[#381b11]"
          : "bg-[#c6dbff] bg-[url('/package-dawn.webp')] text-[#102046]"}`}>
          <div className="flex min-w-0 items-start gap-2 @min-[420px]:gap-3">
            {brands.length === 1 && <PackageBrandIcon group={brands[0]} className="hidden size-7 shrink-0 brightness-0 opacity-80 @min-[340px]:block @min-[420px]:size-8" />}
            <div className="min-w-0">
              <h3 title={title} className="truncate text-[clamp(16px,4.7cqw,21px)] leading-tight font-[670] tracking-[-0.045em]">{title}</h3>
              <p title={subtitle} className="mt-0.5 truncate text-xs font-medium @min-[420px]:text-[13px]">{subtitle}</p>
            </div>
          </div>
          <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-white/90 px-2.5 py-1 text-[11px] font-medium text-[#16281e] @min-[420px]:text-xs">
            <span className="size-1.5 rounded-full bg-[#008963]" />{t(status)}
          </span>
        </div>
        <div className="px-[5%] py-[4%]">
          <div className="flex items-center justify-between gap-3">
            <span className="text-[13px] text-zinc-300">{t("quotaRemaining")}</span>
            <span className="font-semibold text-[color:var(--package-color)]">
              {percent > 0 && percent < 0.1 ? `<${(0.1).toLocaleString(locale)}` : percent.toLocaleString(locale, { maximumFractionDigits: 1 })}%
            </span>
          </div>
          <div className="mt-1 flex flex-wrap items-baseline gap-x-2">
            <strong className="text-[clamp(25px,7.5cqw,33px)] leading-tight font-[625] tracking-[-0.055em] [overflow-wrap:anywhere]">
              {remaining.toLocaleString(locale)}
            </strong>
            <span className="text-xs text-zinc-400 @min-[420px]:text-sm">{t("quotaOfTotal", { quota: compactTokens(key.tokenQuota) })}</span>
          </div>
          <div role="meter" aria-label={t("quotaRemaining")} aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100}
            className="my-3 h-2 overflow-hidden rounded-full bg-[#333339]">
            <div className="h-full rounded-full bg-[var(--package-color)]" style={{ width: `${percent}%` }} />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-1 text-xs text-zinc-300 @min-[420px]:text-[13px]">
            <span className="inline-flex items-center gap-1.5">
              <svg className="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden>
                <circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" />
              </svg>
              {key.expiresAt ? (
                <time dateTime={key.expiresAt.toISOString()} title={formatDate(key.expiresAt, locale, t)}>
                  {t("activeUntil")} {key.expiresAt.toLocaleDateString(locale, { dateStyle: "medium" })}
                </time>
              ) : t("noExpiry")}
            </span>
            {key.expiresAt && (
              <span className={key.expiresAt.getTime() - now.getTime() < 86_400_000 ? "text-[#ffba87]" : "text-zinc-400"}>
                {remainingTime(key.expiresAt, now, t)}
              </span>
            )}
          </div>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t-[1px] border-white/10 pt-3 @min-[420px]:mt-5 @min-[420px]:pt-4">
            {keyControl}
            {manage}
          </div>
        </div>
      </article>
    );
  }

  // Flat list sorted by provider (stable sort keeps the admin-defined `sort`
  // order within each provider) so the grid renders uniform, tidy cells.
  const sortedModels = [...packageModels].sort((a, b) => a.provider.localeCompare(b.provider));
  const providerGroups = new Map<string, typeof sortedModels>();
  for (const model of sortedModels) {
    providerGroups.set(model.provider, [...(providerGroups.get(model.provider) ?? []), model]);
  }
  const providerCount = providerGroups.size;

  const history = (
    <section className="space-y-4">
      <SectionHeading title={t("historyTitle")} subtitle={t("historySubtitle")} />
      <div className="overflow-x-auto rounded-2xl border border-white/[0.08] bg-white/[0.02]">
        <table className="block w-full text-sm md:table md:min-w-[760px]">
          <thead className="hidden bg-white/[0.025] md:table-header-group">
            <tr className="text-[10px] uppercase tracking-[0.1em] text-muted-foreground">
              <th className="px-5 py-3 text-left font-medium">{t("thPackage")}</th>
              <th className="px-5 py-3 text-left font-medium">{t("thDate")}</th>
              <th className="px-5 py-3 text-right font-medium">{t("thQuota")}</th>
              <th className="px-5 py-3 text-right font-medium">{t("thPrice")}</th>
              <th className="px-5 py-3 text-left font-medium">{t("thPayment")}</th>
              <th className="px-5 py-3 text-center font-medium">{t("thStatus")}</th>
              <th className="px-5 py-3 text-right font-medium">{tInvoice("link")}</th>
            </tr>
          </thead>
          <tbody className="block divide-y divide-white/[0.05] md:table-row-group">
            {orders.map((order) => {
              const status = orderStatus(order.status, t);
              const heading = packageHeading(order.package.name, order.package.allowedModels);
              const orderBrands = brandGroupsOf(order.package.allowedModels);
              const orderBrand = orderBrands.length === 1 ? orderBrands[0] : null;
              return (
                <tr key={order.id} className="grid grid-cols-2 items-center gap-2 p-4 hover:bg-white/[0.03] max-md:[&_td]:p-0 md:table-row">
                  <td className="col-span-2 px-5 py-3.5">
                    <div className="flex items-center gap-2.5">
                      <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg border border-white/10 bg-black/30 text-accent">
                        {orderBrand ? <PackageBrandIcon group={orderBrand} className="h-4 w-4" /> : <PackageIcon className="h-3.5 w-3.5" />}
                      </span>
                      <span className="min-w-0 font-medium [overflow-wrap:anywhere]">{heading.title} {heading.subtitle}</span>
                    </div>
                  </td>
                  <td className="whitespace-nowrap px-5 py-3.5 text-xs text-muted-foreground">{formatDate(order.createdAt, locale, t)}</td>
                  <td className="px-5 py-3.5 text-right font-mono text-xs">{(order.tokenQuotaSnapshot ?? order.package.tokenQuota).toLocaleString(locale)}<span className="md:hidden"> token</span></td>
                  <td className="px-5 py-3.5 font-mono text-xs md:text-right">Rp{order.amount.toLocaleString(locale)}</td>
                  <td className="whitespace-nowrap px-5 py-3.5 text-xs text-muted-foreground max-md:text-right">{order.paymentMethod.replaceAll("_", " ")}</td>
                  <td className="px-5 py-3.5 md:text-center"><span className={`inline-flex rounded-full px-2.5 py-1 text-[10px] font-medium ${status.cls}`}>{status.label}</span></td>
                  <td className="px-5 py-3.5 text-right">
                    {order.status === "APPROVED" ? (
                      <Link href={`/invoice/${order.id}`} className="text-xs font-semibold text-accent hover:underline">{tInvoice("link")}</Link>
                    ) : (
                      <span className="text-xs text-muted-foreground">—</span>
                    )}
                  </td>
                </tr>
              );
            })}
            {orders.length === 0 && <tr><td colSpan={7} className="px-5 py-10 text-center text-xs text-muted-foreground">{t("historyEmpty")}</td></tr>}
          </tbody>
        </table>
      </div>
    </section>
  );

  const modelList = (
    <section className="overflow-hidden rounded-2xl border border-white/[0.08] bg-white/[0.02]">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.07] px-5 py-5 sm:px-6">
        <div className="flex items-center gap-2.5">
          <h2 className="text-base font-semibold tracking-tight">{t("modelsTitle")}</h2>
          <span className="rounded-full border border-accent/15 bg-accent/[0.07] px-2 py-0.5 font-mono text-[10px] text-accent">
            {t("modelsActiveCount", { count: packageModels.length })}
          </span>
        </div>
        <span className="shrink-0 text-[11px] text-muted-foreground">
          {t("providersCount", { count: providerCount })}
        </span>
      </div>

      {packageModels.length === 0 ? (
        <div className="px-5 py-10 text-center text-xs text-muted-foreground">
          {t("modelsEmpty")}
        </div>
      ) : (
        <div className="space-y-6 p-4 sm:p-5">
          {[...providerGroups].map(([provider, models]) => {
            const brand = brandGroupOf(`${provider} ${models[0]?.modelId ?? ""}`);
            return (
              <div key={provider}>
                <div className="mb-2.5 flex items-center gap-2.5">
                  <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg border border-white/10 bg-black/30 text-accent">
                    {brand ? <PackageBrandIcon group={brand} className="h-4 w-4" /> : <PackageIcon className="h-3.5 w-3.5" />}
                  </span>
                  <h3 className="text-sm font-semibold tracking-tight">{provider}</h3>
                  <span className="text-[11px] text-muted-foreground">{t("modelsCountShort", { count: models.length })}</span>
                  <span className="h-px flex-1 bg-white/[0.06]" />
                </div>
                <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                  {models.map((model) => (
                    <div
                      key={model.id}
                      className="group flex items-center gap-3 rounded-xl border border-white/[0.06] bg-white/[0.02] px-3.5 py-3 transition hover:border-accent/25 hover:bg-accent/[0.03]"
                    >
                      <div className="min-w-0 flex-1">
                        <code className="block break-all font-mono text-[12px] text-foreground/90" title={model.modelId}>
                          {model.modelId}
                        </code>
                        <div className="mt-1 flex items-center gap-1.5 text-[10px]">
                          <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${model.supportsStreaming ? "bg-emerald-400" : "bg-white/30"}`} />
                          <span className={model.supportsStreaming ? "text-emerald-300" : "text-muted-foreground"}>
                            {model.supportsStreaming ? t("streamBadge") : t("nonStreamBadge")}
                          </span>
                        </div>
                      </div>
                      <CopyButton value={model.modelId} label={t("copyModel")} />
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}
      <div className="flex flex-col gap-2 border-t border-white/[0.07] bg-white/[0.015] px-5 py-4 text-[10px] text-muted-foreground sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <span>{t("modelsFooterNote")}</span>
        <code className="text-foreground/70">GET {PACKAGE_BASE_URL}/models</code>
      </div>
    </section>
  );

  const packageList = (
    <div>
      {activeKeys.length > 0 ? (
        <div className="grid grid-cols-1 gap-5 @min-[680px]:grid-cols-2">
          {activeKeys.map(renderPackage)}
        </div>
      ) : (
        <div className="rounded-2xl bg-white/5 px-5 py-10 text-center">
          <h2 className="text-lg font-semibold">{t("keysEmptyTitle")}</h2>
          <p className="mt-2 text-sm text-zinc-400">{t("keysEmptyDesc")}</p>
          <Link href="/dashboard/beli-paket" className="mt-4 inline-block text-sm font-medium text-[#ffb380] hover:underline">
            {t("keysEmptyCta")}
          </Link>
        </div>
      )}
      {!!inactiveKeys.length && (
        <details className="group mt-5" open={!activeKeys.length}>
          <summary className="flex w-fit cursor-pointer list-none items-center gap-2 py-2 text-[13px] text-zinc-300 hover:text-white">
            <Icon name="down" className="size-4 group-open:rotate-180" />
            {t("inactive", { count: inactiveKeys.length })}
          </summary>
          <div className="divide-y divide-white/10">{inactiveKeys.map(renderPackage)}</div>
          {deletableCount > 0 && <CleanupPackagesButton count={deletableCount} />}
        </details>
      )}
      <div className="mt-5 flex items-center justify-between gap-2 rounded-xl bg-[#141416] px-4 py-3 ring-1 ring-white/10">
        <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1">
          <span className="inline-flex items-center gap-2 text-[13px] text-zinc-400">
            <svg className="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden>
              <path d="M9 15l6-6M8 10l-3 3a4.3 4.3 0 006 6l3-3M10 8l3-3a4.3 4.3 0 016 6l-3 3" />
            </svg>
            {t("baseUrlLabel")}
          </span>
          <code className="text-xs break-all sm:text-[13px]">{PACKAGE_BASE_URL}</code>
        </div>
        <CopyButton value={PACKAGE_BASE_URL} label={t("copyUrl")} />
      </div>
    </div>
  );

  return (
    <div className="@container mx-auto max-w-[1088px] tracking-[-0.018em] text-[#f8f8fa] tabular-nums [--accent:#ffb380] [--muted-foreground:#adadb5]">
      <header className="mb-4 sm:mb-6">
        <div className="flex items-center justify-between gap-2">
          <h1 className="text-[26px] leading-tight font-[645] tracking-[-0.05em] sm:text-[31px]">{t("title")}</h1>
          <Link href="/dashboard/beli-paket" className="inline-flex min-h-10 items-center gap-1.5 rounded-[9px] bg-[#ffb380] px-3 text-[13px] font-semibold text-[#271507] hover:brightness-110 sm:px-4 sm:text-sm">
            <Icon name="plus" />{t("buyNewPackage")}
          </Link>
        </div>
        <p className="mt-1 text-[13px] text-zinc-400 sm:text-sm" title={totalRemaining.toLocaleString(locale)}>
          {t.rich("summary", {
            amount: compactTokens(totalRemaining), count: activeKeys.length,
            b: (text) => <strong className="font-medium text-zinc-100">{text}</strong>,
          })}
        </p>
      </header>
      <PackageTabs count={keys.length} packages={packageList} models={modelList} history={history} />
    </div>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-2 text-[13px]">
      <dt className="text-zinc-400">{label}</dt>
      <dd className="text-right font-medium">{value}</dd>
    </div>
  );
}

function SectionHeading({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <div>
      <h2 className="text-base font-semibold tracking-tight">{title}</h2>
      <p className="mt-0.5 text-xs text-muted-foreground">{subtitle}</p>
    </div>
  );
}

function PackageIcon({ className = "h-5 w-5" }: { className?: string }) {
  return <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true"><path d="M4 7.5 12 3l8 4.5v9L12 21l-8-4.5v-9ZM4 7.5l8 4.5 8-4.5M12 12v9" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" /></svg>;
}
