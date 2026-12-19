import { getLocale, getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { auth } from "@/app/lib/auth";
import { prisma } from "@/app/lib/prisma";
import { API_BASE_URL } from "@/app/lib/site";
import { UNLIMITED, hasPlanAccess } from "@/app/lib/unlimited";
import { planLimits } from "@/app/lib/plan-settings";
import { planSlots } from "@/app/lib/plan-stock";
import { CopyButton } from "@/app/components/model-controls";
import { PackageKey } from "../packages/package-controls";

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
        id: true, key: true, last4: true, name: true, expiresAt: true, tokenUsed: true,
        allowedModels: true, enabled: true, isActive: true, deletedAt: true,
        orders: { where: { status: "APPROVED" }, take: 1, select: { packageId: true } },
      },
    }),
    prisma.order.findMany({
      where: { userId, productTypeSnapshot: UNLIMITED },
      orderBy: { createdAt: "desc" }, take: 20,
      select: { id: true, amount: true, status: true, createdAt: true, package: { select: { name: true } } },
    }),
    prisma.packageModel.findMany({ where: { enabled: true }, select: { modelId: true } }),
    prisma.order.findFirst({ where: { userId, status: "PENDING", productTypeSnapshot: UNLIMITED }, select: { id: true } }),
  ]);
  const enabled = new Set(models.map(m => m.modelId));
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
  const status = { APPROVED: t("approved"), CANCELLED: t("failed"), REJECTED: t("rejected"), PENDING: t("pending") };
  return (
    <div className="mx-auto max-w-[1088px] space-y-8 pb-8 text-zinc-100 tabular-nums [--accent:#ffb380]">
      <header>
        <h1 className="text-3xl font-semibold tracking-[-0.045em]">{t("title")}</h1>
        <p className="mt-2 text-sm leading-relaxed text-zinc-400">{t("subtitle")}</p>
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
      {!occupied && !pending && <section>
        <h2 className="mb-3 text-xl font-semibold tracking-tight">{t("available")}</h2>
        <div className="divide-y divide-white/10 overflow-hidden rounded-2xl bg-[#18181b] ring-1 ring-white/10">
          {plans.map(plan => {
            const available = slots.get(plan.id)?.available ?? 0;
            const limit = limits.get(plan.id);
            const ready = limit && plan.allowedModels.length && plan.allowedModels.every(m => enabled.has(m));
            return (
              <article key={plan.id} className="grid grid-cols-2 items-center gap-x-4 gap-y-5 p-5 lg:grid-cols-[minmax(0,2.5fr)_1fr_1fr_1.2fr_120px] lg:p-6">
                <div className="col-span-2 min-w-0 lg:col-span-1">
                  <div className="mb-2 flex items-center gap-2 text-sm font-medium text-[#ffb380]">
                    <svg width="30" height="18" viewBox="0 0 30 18" fill="none" aria-hidden>
                      <path d="M15 9C10 1 2 1 2 9s8 8 13 0 13-8 13 0-8 8-13 0Z" stroke="currentColor" strokeWidth="2.6" />
                    </svg> Unlimited
                  </div>
                  <h3 className="text-xl font-semibold tracking-tight [overflow-wrap:anywhere]">{plan.name}</h3>
                  {plan.description && <p className="mt-1 text-sm text-zinc-400 [overflow-wrap:anywhere]">{plan.description}</p>}
                  <p className="mt-2 text-[13px] text-zinc-300 [overflow-wrap:anywhere]">{plan.allowedModels.join(" · ")}</p>
                </div>
                <div className="self-start lg:self-center">
                  <p className="text-xs text-zinc-400">{t("period")}</p>
                  <p className="mt-1 font-medium">{t("days", { days: plan.durationDays })}</p>
                </div>
                <div className="self-start lg:self-center">
                  <p className="text-xs text-zinc-400">{t("capacity")}</p>
                  <p className="mt-1 font-medium">{limit ?? "—"}</p>
                </div>
                <div className="lg:text-right">
                  <p className="text-xl font-semibold tracking-tight">{rupiah(plan.price)}</p>
                  {plan.toksPrice && <span className="text-xs text-zinc-400">{t("or")} {plan.toksPrice.toLocaleString(locale)} TOKS</span>}
                </div>
                <div className="text-center lg:ml-3">
                  {ready && available > 0 ? (
                    <Link href={"/checkout/" + plan.id} className="flex min-h-11 items-center justify-center rounded-[10px] bg-[#ffb380] px-5 text-sm font-semibold text-[#281405] hover:brightness-110 focus-visible:outline-offset-4">{t("buy")}</Link>
                  ) : <button disabled className="min-h-11 w-full rounded-[10px] bg-white/5 px-3 text-sm text-zinc-400">{available > 0 ? t("unavailable") : t("sold")}</button>}
                  {available > 0 && <p className="mt-1.5 text-xs text-zinc-400">{t("stock", { stock: available })}</p>}
                </div>
              </article>
            );
          })}
          {!plans.length && <div className="bg-[linear-gradient(90deg,#151519_5%,#151519e8_43%,#15151925),url('/package-sunset.webp')] bg-cover bg-center px-6 py-10">
            <p className="max-w-60 font-medium">{t("empty")}</p>
            <Link className="mt-3 inline-block text-sm text-[#ffb380] hover:underline" href="/dashboard/beli-paket">{t("alternative")}</Link>
          </div>}
        </div>
        {!!plans.length && <p className="mt-4 text-sm leading-relaxed text-zinc-400">{t("rule")}</p>}
      </section>}
      {!!inactive.length && (
        <details>
          <summary className="cursor-pointer text-sm font-medium">{t("inactive")} ({inactive.length})</summary>
          {inactive.map(k => <div className="flex flex-wrap justify-between gap-2 border-b border-white/10 py-3 text-sm text-zinc-300" key={k.id}>
            <span className="break-all">{k.name} · {k.expiresAt && k.expiresAt <= now ? t("expired") : t("paused")}</span>
            <span>{t("used")} · {k.tokenUsed.toLocaleString(locale)}</span>
          </div>)}
        </details>
      )}
      {!!orders.length && (
        <details>
          <summary className="cursor-pointer text-sm font-medium">{t("history")}</summary>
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
