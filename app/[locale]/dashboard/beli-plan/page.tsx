import { getLocale, getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { auth } from "@/app/lib/auth";
import { prisma } from "@/app/lib/prisma";
import { API_BASE_URL } from "@/app/lib/site";
import { UNLIMITED, hasPlanAccess } from "@/app/lib/unlimited";
import { planLimits } from "@/app/lib/plan-settings";
import { planSlots } from "@/app/lib/plan-stock";
import { brandGroupsOf, PackageBrandIcon } from "@/app/components/package-brand-icon";
import { packageModelTitle } from "../beli-paket/package-options";
import { PlanPicker } from "./plan-picker";
import { groupPlans } from "./plan-options";
import { ShowUsage } from "./show-usage";
import { canShowUsage, usageHours } from "./usage-card";
import { CopyButton, Icon } from "@/app/components/model-controls";
import { PackageKey } from "../packages/package-controls";

export const dynamic = "force-dynamic";

function UnlimitedIcon({ className }: { className: string }) {
  return (
    <svg viewBox="0 0 30 18" className={className} fill="none" aria-hidden>
      <path d="M15 9C10 1 2 1 2 9s8 8 13 0 13-8 13 0-8 8-13 0Z" stroke="currentColor" strokeWidth="2.6" />
    </svg>
  );
}

export default async function BuyPlanPage() {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return null;
  const t = await getTranslations("BuyPlan");
  const copy = await getTranslations("MyPackages");
  const locale = await getLocale();
  const [plans, keys, orders, models, pending] = await Promise.all([
    prisma.package.findMany({
      where: { isActive: true, productType: UNLIMITED },
      orderBy: [{ sort: "asc" }, { price: "asc" }],
    }),
    prisma.apiKey.findMany({
      where: { userId, billingMode: UNLIMITED, deletedAt: null },
      orderBy: { createdAt: "desc" },
      select: {
        id: true, key: true, last4: true, name: true, createdAt: true, expiresAt: true, tokenUsed: true,
        allowedModels: true, enabled: true, isActive: true, deletedAt: true,
        orders: { where: { status: "APPROVED" }, take: 1, select: { packageId: true, amount: true } },
      },
    }),
    prisma.order.findMany({
      where: { userId, productTypeSnapshot: UNLIMITED },
      orderBy: { createdAt: "desc" }, take: 20,
      select: { id: true, amount: true, status: true, createdAt: true, package: { select: { name: true } } },
    }),
    prisma.packageModel.findMany({ where: { enabled: true }, select: { modelId: true, name: true } }),
    prisma.order.findFirst({ where: { userId, status: "PENDING", productTypeSnapshot: UNLIMITED }, select: { id: true } }),
  ]);
  const names = new Map(models.map(m => [m.modelId, m.name]));
  const ids = plans.map(p => p.id);
  const [limits, slots] = await Promise.all([
    planLimits([...new Set([...ids, ...keys.flatMap(k => k.orders.map(o => o.packageId))])]),
    planSlots(prisma, ids),
  ]);
  const groups = groupPlans(plans, new Set(names.keys()), limits, slots);
  const now = new Date();
  const occupied = keys.some(k => k.expiresAt && k.expiresAt > now);
  const active = keys.filter(k => k.enabled && k.isActive && hasPlanAccess(k, now));
  const inactive = keys.filter(k => !active.includes(k));
  const base = API_BASE_URL + "/package";
  const date = (v: Date) => v.toLocaleString(locale, { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Jakarta" }) + " WIB";
  const rupiah = (v: number) => "Rp" + v.toLocaleString("id-ID");
  // Kartu pamer memakai data yang sudah dibaca di atas, tanpa query tambahan.
  const showUsage = (k: typeof keys[number], compact = false) => {
    const tokens = Number(k.tokenUsed);
    const price = k.orders[0]?.amount ?? 0;
    if (!canShowUsage(tokens, price)) return null;
    const [first] = k.allowedModels;
    const known = first && names.get(first)?.trim();
    const model = k.allowedModels.length !== 1 ? t("modelCount", { count: k.allowedModels.length })
      : known && known !== first ? known : packageModelTitle(first.replace(/:unli$/i, ""));
    const end = k.expiresAt && k.expiresAt < now ? k.expiresAt : now;
    return <ShowUsage key={tokens} tokens={tokens} price={price} hours={usageHours(k.createdAt, end)} model={model} compact={compact} />;
  };
  const status = { APPROVED: t("approved"), CANCELLED: t("failed"), REJECTED: t("rejected"), PENDING: t("pending") };
  return (
    <div className="mx-auto max-w-[1088px] space-y-8 pb-8 text-zinc-100 tabular-nums [--accent:#ffb380]">
      <header>
        <h1 className="text-[28px] leading-tight font-semibold tracking-[-0.045em] sm:text-[34px]">{t("title")}</h1>
        <p className="mt-2 text-sm leading-relaxed text-zinc-400 sm:text-[15px]">{t("subtitle")}</p>
      </header>
      {pending && <p role="status" className="rounded-xl bg-amber-300/10 p-4 text-sm text-amber-200">{t("waiting")}</p>}
      {active.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-xl font-semibold tracking-tight">{t("mine")}</h2>
          {active.map(k => {
            const limit = limits.get(k.orders[0]?.packageId);
            return (
              <article key={k.id} className="overflow-hidden rounded-2xl bg-[#19191c] ring-1 ring-white/10">
                <div className="flex flex-wrap items-center justify-between gap-3 bg-[url('/package-dawn.webp')] bg-cover bg-[center_32%] p-5 text-[#101d39]">
                  <h3 className="max-w-full rounded-lg bg-white/85 px-3 py-1 text-lg font-semibold tracking-tight [overflow-wrap:anywhere]">{k.name}</h3>
                  <span className="rounded-full bg-white/90 px-3 py-1 text-xs font-semibold">{limit ? t("limit", { limit }) : t("unavailable")}</span>
                </div>
                <div className="grid items-center gap-4 p-5 sm:grid-cols-2 lg:grid-cols-3">
                  <div>
                    <p className="text-xs text-zinc-400">{t("used")}</p>
                    <p className="mt-1 text-2xl font-semibold tracking-tight">{k.tokenUsed.toLocaleString(locale)}</p>
                    <div className="mt-3 empty:hidden">{showUsage(k)}</div>
                  </div>
                  <div>
                    <p className="text-xs text-zinc-400">{t("until")}</p>
                    <p className="mt-1 text-sm font-medium">{k.expiresAt && date(k.expiresAt)}</p>
                  </div>
                  {k.key && <PackageKey secret={k.key} masked={"sk_••••••" + (k.last4 || k.key.slice(-4))} />}
                  <div className="flex flex-wrap gap-x-5 border-t border-white/10 pt-2 sm:col-span-2 lg:col-span-3">
                    {k.allowedModels.map(m => <div className="flex min-w-0 items-center gap-2" key={m}>
                      <code className="text-xs break-all">{m}</code>
                      <CopyButton value={m} label={copy("copyModel")} />
                    </div>)}
                  </div>
                </div>
              </article>
            );
          })}
          <div className="flex flex-wrap items-center gap-x-3 text-sm text-zinc-400">
            <span>Base URL</span><code className="text-xs break-all text-white">{base}</code>
            <CopyButton value={base} label={copy("copyUrl")} />
          </div>
          <p className="text-xs leading-relaxed text-zinc-400">{t("usageNote")} {t("rule")}</p>
        </section>
      )}
      {!occupied && !pending && <section aria-label={t("available")} className="@container">
        <div className="space-y-6">
          {groups.map(({ key, models: ids, days, options }) => {
            const first = ids[0];
            const modelName = names.get(first)?.trim();
            const fallbackTitle = first && packageModelTitle(first.replace(/:unli$/i, ""));
            const title = ids.length === 1
              ? modelName && modelName !== first ? modelName : fallbackTitle
              : t("modelCount", { count: ids.length });
            const brands = brandGroupsOf(ids);
            const labels = new Set([title, ...ids].map(label => label.toLowerCase()));
            const choices = options.map(option => ({
              ...option,
              name: labels.has(option.name.toLowerCase()) ? "" : option.name,
              description: labels.has(option.description.toLowerCase()) || option.description === option.name ? "" : option.description,
            }));
            return (
              <article key={key} className="grid overflow-hidden rounded-2xl border border-white/10 bg-[#1a1a1e] @min-[740px]:grid-cols-[minmax(0,1.07fr)_minmax(365px,1fr)] @min-[740px]:rounded-[22px]">
                <div className="relative isolate flex min-h-[212px] min-w-0 flex-col items-start justify-end bg-[url('/auth-panorama.webp')] bg-cover bg-[center_57%] p-5 text-white @min-[740px]:min-h-[400px] @min-[740px]:bg-center @min-[740px]:p-6 @min-[940px]:p-8">
                  <div className="absolute inset-0 -z-10 bg-[linear-gradient(0deg,#101021ed_0%,#10102199_56%,#10102100_99%)] @min-[740px]:bg-[linear-gradient(0deg,#101021ed_0%,#10102177_45%,#10102100_80%)]" />
                  <div className="mb-3 flex flex-wrap gap-2" aria-hidden>
                    {brands.length ? brands.map(brand => brand === "deepseek" ? (
                      <img key={brand} src="/logos/deepseek-harness.svg" alt="" width="50" height="50" className="size-10 drop-shadow-lg @min-[740px]:size-12" />
                    ) : <PackageBrandIcon key={brand} group={brand} className="size-10 brightness-0 invert @min-[740px]:size-12" />) : <UnlimitedIcon className="size-11" />}
                  </div>
                  <h2 className="max-w-full text-2xl leading-[1.15] font-semibold tracking-[-0.045em] [overflow-wrap:anywhere] @min-[740px]:text-[clamp(25px,3.35cqw,34px)]">{title}</h2>
                  {ids.map(id => (
                    <div key={id} className="mt-1 flex max-w-full items-center gap-1 text-[#e0e0eb] [--muted-foreground:#e0e0eb]">
                      <code className="text-[11px] tracking-tight [overflow-wrap:anywhere] @min-[420px]:text-xs">{id}</code>
                      <CopyButton value={id} label={copy("copyModel")} />
                    </div>
                  ))}
                  <div className="mt-3 flex flex-wrap gap-x-4 gap-y-2 text-[13px] font-medium @min-[740px]:mt-5">
                    <span className="flex items-center gap-1.5"><UnlimitedIcon className="size-5" />{t("unlimited")}</span>
                    <span className="flex items-center gap-1.5">
                      <svg className="size-[18px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden>
                        <circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" />
                      </svg>
                      {days === 1 ? t("oneDay") : t("days", { days })}
                    </span>
                  </div>
                </div>
                <PlanPicker options={choices} />
              </article>
            );
          })}
          {!groups.length && <div className="rounded-2xl bg-[linear-gradient(90deg,#151519_5%,#151519e8_43%,#15151925),url('/package-sunset.webp')] bg-cover bg-center px-6 py-10">
            <p className="max-w-60 font-medium">{t("empty")}</p>
            <Link className="mt-3 inline-block text-sm text-[#ffb380] hover:underline" href="/dashboard/beli-paket">{t("alternative")}</Link>
          </div>}
        </div>
        {!!groups.length && <p className="mt-4 flex items-start gap-2 text-[13px] leading-relaxed text-zinc-400"><Icon name="info" className="mt-0.5 size-4 shrink-0" />{t("rule")}</p>}
      </section>}
      {!!inactive.length && (
        <details>
          <summary className="cursor-pointer text-sm font-medium">{t("inactive")} ({inactive.length})</summary>
          {inactive.map(k => <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-white/10 py-3 text-sm text-zinc-300" key={k.id}>
            <span className="break-all">{k.name} · {k.expiresAt && k.expiresAt <= now ? t("expired") : t("paused")}</span>
            <span className="flex flex-wrap items-center gap-x-3">{t("used")} · {k.tokenUsed.toLocaleString(locale)}{showUsage(k, true)}</span>
          </div>)}
        </details>
      )}
      {!!orders.length && (
        <details className="group border-t border-white/10">
          <summary className="flex cursor-pointer list-none items-center gap-2.5 py-4 text-[15px] font-medium tracking-tight [&::-webkit-details-marker]:hidden">
            <svg className="size-[19px] text-zinc-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d="M3 11a9 9 0 1 1 2 7M3 5v6h6m3-4v5l3 2" />
            </svg>
            {t("history")}
            <Icon name="down" className="ml-auto size-5 text-zinc-400 group-open:rotate-180" />
          </summary>
          {orders.map(o => <div key={o.id} className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 py-3 text-sm">
            <div className="min-w-0 flex-1 basis-48"><p className="break-all">{o.package.name}</p><p className="text-xs text-zinc-400">{date(o.createdAt)}</p></div>
            <span>{rupiah(o.amount)}</span>
            <span className="text-zinc-400">{status[o.status as keyof typeof status] ?? o.status}</span>
            {o.status === "APPROVED" && <Link className="text-[#ffb380] hover:underline" href={"/invoice/" + o.id}>{t("invoice")}</Link>}
          </div>)}
        </details>
      )}
    </div>
  );
}
