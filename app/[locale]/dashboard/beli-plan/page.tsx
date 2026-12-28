import { getLocale, getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { auth } from "@/app/lib/auth";
import { prisma } from "@/app/lib/prisma";
import { API_BASE_URL } from "@/app/lib/site";
import { PLAN_EXTENSION, UNLIMITED, extendedExpiry, hasPlanAccess, orderTerms } from "@/app/lib/unlimited";
import { planLimits } from "@/app/lib/plan-settings";
import { planSlots } from "@/app/lib/plan-stock";
import { canBuyerCancel } from "@/app/lib/pending-expiry";
import { PendingOrder } from "@/app/components/cancel-order";
import { packageModelTitle } from "../beli-paket/package-options";
import { PlanCatalog } from "./plan-catalog";
import { groupPlans, planModels } from "./plan-options";
import { ShowUsage } from "./show-usage";
import { usageHours, usageTarget } from "./usage-card";
import { PlanSetup } from "./plan-setup";
import { PlanTime } from "./plan-time";
import { Icon } from "@/app/components/model-controls";

export const dynamic = "force-dynamic";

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
        orders: {
          where: { status: "APPROVED" },
          select: { packageId: true, amount: true, paymentMethod: true, productTypeSnapshot: true },
        },
      },
    }),
    prisma.order.findMany({
      where: { userId, productTypeSnapshot: { in: [UNLIMITED, PLAN_EXTENSION] } },
      orderBy: { createdAt: "desc" }, take: 20,
      select: { id: true, amount: true, status: true, createdAt: true, productTypeSnapshot: true, package: { select: { name: true } } },
    }),
    prisma.packageModel.findMany({ where: { enabled: true }, select: { modelId: true, name: true } }),
    prisma.order.findFirst({
      where: { userId, status: "PENDING", productTypeSnapshot: { in: [UNLIMITED, PLAN_EXTENSION] } },
      select: { id: true, status: true, paymentMethod: true, productTypeSnapshot: true, package: { select: { name: true } } },
    }),
  ]);
  const names = new Map(models.map(m => [m.modelId, m.name]));
  const ids = plans.map(p => p.id);
  const [limits, slots] = await Promise.all([
    planLimits([...new Set([...ids, ...keys.flatMap(k => k.orders.map(o => o.packageId))])]),
    planSlots(prisma, ids),
  ]);
  const now = new Date();
  const occupied = keys.some(k => k.expiresAt && k.expiresAt > now);
  const active = keys.filter(k => k.enabled && k.isActive && hasPlanAccess(k, now));
  const inactive = keys.filter(k => !active.includes(k));
  const base = API_BASE_URL + "/package";
  const date = (v: Date) => v.toLocaleString(locale, { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Jakarta" }) + " WIB";
  const rupiah = (v: number) => "Rp" + v.toLocaleString("id-ID");
  const orderName = (o: { productTypeSnapshot: string | null; package: { name: string } }) =>
    o.productTypeSnapshot === PLAN_EXTENSION ? t("extendOrder", { name: o.package.name }) : o.package.name;
  // Satu key bisa punya beberapa order: pembelian pertama dan perpanjangannya.
  const paid = (k: typeof keys[number]) => k.orders.reduce((sum, o) => sum + o.amount, 0);
  const extendOffer = (k: typeof keys[number]) => {
    const bought = k.orders.find(o => o.productTypeSnapshot === UNLIMITED && o.paymentMethod !== "ADMIN_GRANT");
    const plan = plans.find(p => p.id === bought?.packageId);
    if (!plan || pending || !k.expiresAt || !limits.has(plan.id) || !plan.allowedModels.every(id => names.has(id))) return null;
    const terms = orderTerms(plan, true);
    return { ...terms, href: `/checkout/${plan.id}?renew=${k.id}`, until: date(extendedExpiry(k.expiresAt, terms.hours, now)) };
  };
  const modelTitle = (modelIds: string[]) => {
    const [first] = modelIds;
    if (modelIds.length !== 1) return t("modelCount", { count: modelIds.length });
    const name = names.get(first)?.trim();
    return name && name !== first ? name : packageModelTitle(first.replace(/:unli$/i, ""));
  };
  // Nama atau deskripsi yang hanya mengulang nama model tidak ditampilkan.
  const catalog = planModels(groupPlans(plans, new Set(names.keys()), limits, slots)).map(model => {
    const title = modelTitle(model.models);
    const labels = new Set([title, ...model.models].map(label => label.toLowerCase()));
    return {
      ...model, title,
      durations: model.durations.map(({ days, options }) => ({
        days,
        options: options.map(option => ({
          ...option,
          name: labels.has(option.name.toLowerCase()) ? "" : option.name,
          description: labels.has(option.description.toLowerCase()) || option.description === option.name ? "" : option.description,
        })),
      })),
    };
  });
  // Kartu pamer memakai data yang sudah dibaca di atas, tanpa query tambahan.
  const showUsage = (k: typeof keys[number], compact = false) => {
    const tokens = Number(k.tokenUsed);
    const price = paid(k);
    if (tokens < usageTarget(price)) return null;
    const end = k.expiresAt && k.expiresAt < now ? k.expiresAt : now;
    return <ShowUsage key={tokens} tokens={tokens} price={price} hours={usageHours(k.createdAt, end)} model={modelTitle(k.allowedModels)} compact={compact} />;
  };
  const lockedUsage = (k: typeof keys[number]) => {
    const target = usageTarget(paid(k));
    const percent = Math.min(100, (Number(k.tokenUsed) / target) * 100);
    const tokens = t("cardMillion", { value: (target / 1_000_000).toLocaleString(locale, { maximumFractionDigits: 1 }) });
    return (
      <div className="flex min-w-0 flex-[1_1_210px] items-center gap-3 text-zinc-300">
        <svg className="size-5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" />
        </svg>
        <div className="min-w-0 flex-1">
          <p className="text-[13px] leading-snug">{t("showLocked", { tokens })}</p>
          <div role="meter" aria-label={t("showLocked", { tokens })} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.floor(percent)}
            className="mt-1.5 h-1 overflow-hidden rounded-full bg-[#303037]">
            <div className="h-full min-w-1 rounded-full bg-[#ffb380]" style={{ width: `${percent}%` }} />
          </div>
        </div>
      </div>
    );
  };
  const status = { APPROVED: t("approved"), CANCELLED: t("failed"), REJECTED: t("rejected"), PENDING: t("pending") };
  return (
    <div className="mx-auto max-w-[1088px] space-y-8 pb-8 text-zinc-100 tabular-nums [--accent:#ffb380]">
      <header>
        <h1 className="text-[28px] leading-tight font-semibold tracking-[-0.045em] sm:text-[34px]">{t("title")}</h1>
        <p className="mt-2 text-sm leading-relaxed text-zinc-400 sm:text-[15px]">{t("subtitle")}</p>
      </header>
      {pending && (canBuyerCancel(pending)
        ? <PendingOrder orderId={pending.id} name={orderName(pending)} />
        : <p role="status" className="rounded-xl bg-amber-300/10 p-4 text-sm text-amber-200">{t("waiting")}</p>)}
      {active.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-xl font-semibold tracking-tight">{t("mine")}</h2>
          {active.map(k => {
            const limit = limits.get(k.orders[0]?.packageId);
            const extend = extendOffer(k);
            return (
              <div key={k.id} className="@container">
                <article className="grid overflow-hidden rounded-[20px] bg-[#151518] ring-1 ring-white/10 @min-[760px]:grid-cols-2">
                  <div className="@container flex min-w-0 flex-col justify-between gap-7 p-5 @min-[760px]:p-8">
                    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5">
                      <h3 className="text-lg leading-tight font-semibold tracking-tight [overflow-wrap:anywhere] @min-[420px]:text-[21px]">{modelTitle(k.allowedModels)}</h3>
                      <p className="flex items-center gap-2 text-sm text-zinc-300">
                        <span className="size-2 shrink-0 rounded-full bg-[#3ecf8e]" aria-hidden />{limit ? t("limit", { limit }) : t("unavailable")}
                      </p>
                    </div>
                    {k.expiresAt && <PlanTime start={k.createdAt.getTime()} end={k.expiresAt.getTime()} serverNow={now.getTime()} until={date(k.expiresAt)} />}
                    {extend && (
                      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 rounded-xl bg-[#1f1f24] p-3.5">
                        <div className="min-w-0 flex-auto">
                          <p className="text-sm font-semibold">{t("extendPrice", { price: rupiah(extend.price) })}</p>
                          <p className="mt-0.5 text-[13px] leading-relaxed text-zinc-400">{t("extendUntil", { date: extend.until })}</p>
                        </div>
                        <Link href={extend.href} className="flex min-h-11 flex-auto items-center justify-center rounded-[10px] bg-[#ffb17d] px-4 text-sm font-semibold text-[#281709] hover:brightness-110 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#ffb17d]">
                          {t("extend")}
                        </Link>
                      </div>
                    )}
                    <div className="flex flex-wrap items-center gap-x-9 gap-y-4">
                      <div>
                        <p className="text-2xl leading-tight font-semibold tracking-[-0.035em]">{k.tokenUsed.toLocaleString(locale)}</p>
                        <p className="mt-1 text-[13px] text-zinc-400">{t("usedShort")}</p>
                      </div>
                      {showUsage(k) ?? lockedUsage(k)}
                    </div>
                  </div>
                  <PlanSetup base={base} secret={k.key} masked={"sk_••••••" + (k.last4 || k.key?.slice(-4) || "••••")} models={k.allowedModels} />
                </article>
              </div>
            );
          })}
          <p className="text-xs leading-relaxed text-zinc-400">{t("usageNote")} {t("rule")}</p>
        </section>
      )}
      {!occupied && !pending && <section aria-label={t("available")} className="@container">
        {catalog.length ? <PlanCatalog models={catalog} copyLabel={copy("copyModel")} /> : (
          <div className="rounded-2xl bg-[linear-gradient(90deg,#151519_5%,#151519e8_43%,#15151925),url('/package-sunset.webp')] bg-cover bg-center px-6 py-10">
            <p className="max-w-60 font-medium">{t("empty")}</p>
            <Link className="mt-3 inline-block text-sm text-[#ffb380] hover:underline" href="/dashboard/beli-paket">{t("alternative")}</Link>
          </div>
        )}
        {!!catalog.length && <p className="mt-4 flex items-start gap-2 text-[13px] leading-relaxed text-zinc-400"><Icon name="info" className="mt-0.5 size-4 shrink-0" />{t("rule")}</p>}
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
            <div className="min-w-0 flex-1 basis-48"><p className="break-all">{orderName(o)}</p><p className="text-xs text-zinc-400">{date(o.createdAt)}</p></div>
            <span>{rupiah(o.amount)}</span>
            <span className="text-zinc-400">{status[o.status as keyof typeof status] ?? o.status}</span>
            {o.status === "APPROVED" && <Link className="text-[#ffb380] hover:underline" href={"/invoice/" + o.id}>{t("invoice")}</Link>}
          </div>)}
        </details>
      )}
    </div>
  );
}
