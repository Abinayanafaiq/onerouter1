import type { Prisma } from "@prisma/client";
import { Link } from "@/i18n/navigation";
import { requireAdmin } from "@/app/lib/admin-guard";
import { prisma } from "@/app/lib/prisma";
import { planLimits } from "@/app/lib/plan-settings";
import { planActivities, planLiveKey } from "@/app/lib/plan-concurrency";
import { ResetRequests } from "./reset-requests";
import { formatPlanDate, UNLIMITED } from "@/app/lib/unlimited";
import { ExtendPlan } from "./extend-plan";
import { DeletePlan } from "./delete-plan";

export const dynamic = "force-dynamic";
const PAGE_SIZE = 25;

type Params = Promise<Record<string, string | string[] | undefined>>;

export default async function AdminUnlimited({ searchParams }: { searchParams: Params }) {
  await requireAdmin();
  const params = await searchParams;
  const q = typeof params.q === "string" ? params.q.trim().slice(0, 160) : "";
  const status = params.status === "active" || params.status === "expired" || params.status === "deleted" ? params.status : "";
  const granted = params.source === "grant";
  const now = new Date();
  const where: Prisma.OrderWhereInput = {
    status: "APPROVED", productTypeSnapshot: UNLIMITED,
    paymentMethod: granted ? "ADMIN_GRANT" : { not: "ADMIN_GRANT" },
    ...(q && { OR: [
      { user: { email: { contains: q, mode: "insensitive" } } },
      { user: { name: { contains: q, mode: "insensitive" } } },
      { apiKey: { name: { contains: q, mode: "insensitive" } } },
      { id: q },
    ] }),
    ...(status === "active" && { apiKey: {
      billingMode: UNLIMITED, deletedAt: null, enabled: true, isActive: true,
      expiresAt: { gt: now }, allowedModels: { isEmpty: false },
    } }),
    ...(status === "expired" && { apiKey: { billingMode: UNLIMITED, deletedAt: null, expiresAt: { lte: now } } }),
    ...(status === "deleted" && { apiKey: { billingMode: UNLIMITED, deletedAt: { not: null } } }),
  };
  const count = await prisma.order.count({ where });
  const pages = Math.max(1, Math.ceil(count / PAGE_SIZE));
  const page = Math.min(pages, Math.max(1, Math.floor(Number(params.page)) || 1));
  const orders = await prisma.order.findMany({
    where,
    orderBy: [{ activatedAt: "desc" }, { id: "desc" }],
    take: PAGE_SIZE,
    skip: (page - 1) * PAGE_SIZE,
    select: {
      id: true, packageId: true, userId: true, activatedAt: true, createdAt: true, amount: true,
      user: { select: { email: true, name: true } },
      package: { select: { name: true } },
      apiKey: { select: {
        name: true, userId: true, enabled: true, isActive: true, billingMode: true,
        deletedAt: true, expiresAt: true, tokenUsed: true, allowedModels: true,
      } },
    },
  });
  const [limits, activity] = await Promise.all([
    planLimits([...new Set(orders.map(o => o.packageId))]),
    planActivities(orders.filter(o => o.apiKey?.expiresAt && o.apiKey.expiresAt > now && !o.apiKey.deletedAt)),
  ]);

  function href(target: number, gifts = granted) {
    const query = new URLSearchParams();
    if (q) query.set("q", q);
    if (status) query.set("status", status);
    if (gifts) query.set("source", "grant");
    if (target > 1) query.set("page", String(target));
    return "/admin/unlimited" + (query.size ? "?" + query : "");
  }

  return (
    <div className="space-y-5 tabular-nums">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Plan Unlimited</h1>
          <p className="mt-1 text-sm text-neutral-400">Kelola masa aktif dan akses plan setiap pengguna.</p>
        </div>
        <Link href="/admin/packages" className="rounded-lg border border-neutral-700 px-3 py-2 text-sm hover:bg-neutral-800">Kelola plan &amp; stok</Link>
      </header>
      <nav aria-label="Sumber plan" className="flex gap-6 border-b border-white/10 text-sm">
        {[false, true].map(gifts => (
          <Link key={String(gifts)} href={href(1, gifts)} aria-current={granted === gifts ? "page" : undefined}
            className={"-mb-px border-b-2 py-3 font-medium " + (granted === gifts ? "border-[#ffb380] text-white" : "border-transparent text-zinc-400 hover:text-white")}>
            {gifts ? "Pemberian admin" : "Pembeli"}
          </Link>
        ))}
      </nav>
      <form method="get" className="flex flex-wrap items-center gap-2 text-sm">
        {granted && <input type="hidden" name="source" value="grant" />}
        <input type="search" key={q} defaultValue={q} name="q" maxLength={160} aria-label="Cari pembeli atau plan"
          placeholder="Cari email, nama, plan, atau ID pesanan" className="h-10 min-w-0 flex-1 basis-72 rounded-lg border border-neutral-700 bg-neutral-900 px-3" />
        <select name="status" key={status} defaultValue={status} aria-label="Status plan"
          className="h-10 rounded-lg border border-neutral-700 bg-neutral-900 px-3">
          <option value="">Semua status</option>
          <option value="active">Aktif</option>
          <option value="expired">Kedaluwarsa</option>
          <option value="deleted">Dihapus</option>
        </select>
        <button className="h-10 cursor-pointer rounded-lg bg-neutral-100 px-4 font-medium text-neutral-950 hover:bg-white">Cari</button>
        {(q || status) && <Link href={granted ? "/admin/unlimited?source=grant" : "/admin/unlimited"} className="px-2 text-zinc-400 hover:text-white">Reset</Link>}
      </form>
      <div className="overflow-hidden rounded-xl border border-white/10 bg-neutral-900">
        <div className="overflow-x-auto">
          <table className="block w-full text-left text-sm lg:table">
            <thead className="hidden bg-white/[0.025] text-xs text-neutral-400 lg:table-header-group">
              <tr>{["Pengguna", "Plan", "Total token", "Masa aktif", "Tindakan"].map(title =>
                <th key={title} className="px-4 py-3 font-medium">{title}</th>)}</tr>
            </thead>
            <tbody className="block divide-y divide-white/10 lg:table-row-group">
              {orders.map(o => {
                const key = o.apiKey;
                const expires = key?.expiresAt;
                const name = key?.name || o.package.name;
                const expired = !!expires && expires <= now;
                const deleted = key?.deletedAt;
                const owned = key?.billingMode === UNLIMITED && key.userId === o.userId && !deleted;
                const usable = owned && key.enabled && key.isActive && !!key.allowedModels.length && !!expires;
                const actionProps = owned && expires ? {
                  orderId: o.id, email: o.user.email, plan: name, expiresAt: expires.toISOString(), granted,
                } : null;
                const limit = limits.get(o.packageId);
                const live = usable && !expired ? activity.get(planLiveKey(o.userId, o.packageId)) : null;
                return (
                  <tr key={o.id} className="grid gap-3 p-4 hover:bg-white/[0.015] lg:table-row lg:[&>td]:px-4 lg:[&>td]:py-4">
                    <td className="min-w-0 lg:max-w-56">
                      <Link href={"/admin/wallets/" + o.userId} className="font-medium [overflow-wrap:anywhere] hover:underline">{o.user.email}</Link>
                      {o.user.name && <p className="mt-1 text-xs text-neutral-400 [overflow-wrap:anywhere]">{o.user.name}</p>}
                    </td>
                    <td className="min-w-0 lg:max-w-60">
                      <p className="font-medium [overflow-wrap:anywhere]">{name}</p>
                      <p className="mt-1 text-xs text-neutral-400">
                        {!limit ? "Batas belum tersedia" : usable && !expired
                          ? (live?.count ?? 0) + " / " + limit + " request aktif"
                          : limit + " request bersamaan"}
                      </p>
                      <Link href={"/admin/orders/" + o.id} className="mt-1 inline-block text-xs text-[#ffc59e] hover:underline">
                        {granted ? "Diberikan" : "Rp" + o.amount.toLocaleString("id-ID")} · {formatPlanDate(o.activatedAt ?? o.createdAt)}
                      </Link>
                    </td>
                    <td className="text-sm font-medium"><span className="mr-2 text-xs text-neutral-400 lg:hidden">Total token</span>{key?.tokenUsed.toLocaleString("id-ID") ?? "—"}</td>
                    <td>
                      <span className={"text-xs font-semibold " + (deleted ? "text-red-300" : expired ? "text-amber-300" : usable ? "text-emerald-300" : "text-neutral-400")}>
                        {deleted ? "Dihapus" : expired ? "Kedaluwarsa" : usable ? "Aktif" : "Nonaktif"}
                      </span>
                      <p className="mt-1 text-xs whitespace-nowrap text-neutral-300">{deleted ? formatPlanDate(deleted) : expires ? formatPlanDate(expires) : "—"}</p>
                    </td>
                    <td>
                      {actionProps ? (
                        <div className="flex flex-wrap items-center gap-1">
                          {usable && <ExtendPlan {...actionProps} />}
                          {live && live.count > 0 && <ResetRequests key={live.snapshot} endpoint={"/api/admin/unlimited/" + encodeURIComponent(o.id) + "/reset"}
                            note="Reset tidak mengubah masa aktif atau stok penjualan."
                            email={o.user.email} plan={name} count={live.count} snapshot={live.snapshot} />}
                          <DeletePlan {...actionProps} expired={expired} />
                        </div>
                      ) : <span className="text-xs text-neutral-500">—</span>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {!orders.length && <p className="p-8 text-center text-sm text-neutral-400">
          {q || status ? "Tidak ada hasil yang cocok. Coba ubah pencarian atau status." : granted ? "Belum ada plan pemberian admin." : "Belum ada pembelian Unlimited yang dikonfirmasi."}
        </p>}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-neutral-400">
        <p>{count.toLocaleString("id-ID")} {granted ? "pemberian" : "pembelian"} · Halaman {page} dari {pages}</p>
        <div className="flex gap-4 text-white">
          {page > 1 && <Link href={href(page - 1)}>← Sebelumnya</Link>}
          {page < pages && <Link href={href(page + 1)}>Berikutnya →</Link>}
        </div>
      </div>
    </div>
  );
}
