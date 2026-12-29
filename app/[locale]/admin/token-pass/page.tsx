import type { Prisma } from "@prisma/client";
import { Link } from "@/i18n/navigation";
import { requireAdmin } from "@/app/lib/admin-guard";
import { prisma } from "@/app/lib/prisma";
import { planLimits } from "@/app/lib/plan-settings";
import { passLiveKey, slotActivities } from "@/app/lib/plan-concurrency";
import { formatPlanDate } from "@/app/lib/unlimited";
import { ResetRequests } from "../unlimited/reset-requests";

export const dynamic = "force-dynamic";
const PAGE_SIZE = 25;

const statuses = { active: "Aktif", depleted: "Kuota habis", expired: "Kedaluwarsa", deleted: "Dihapus" };
type Status = keyof typeof statuses;
type Params = Promise<Record<string, string | string[] | undefined>>;

export default async function AdminTokenPass({ searchParams }: { searchParams: Params }) {
  await requireAdmin();
  const params = await searchParams;
  const q = typeof params.q === "string" ? params.q.trim().slice(0, 160) : "";
  const status = typeof params.status === "string" && Object.hasOwn(statuses, params.status) ? params.status as Status : "";
  const granted = params.source === "grant";
  const now = new Date();

  // Token Pass adalah paket token yang punya batas bersamaan sendiri.
  const packages = await prisma.package.findMany({ where: { productType: "TOKEN_PACKAGE" }, select: { id: true } });
  const limits = await planLimits(packages.map(p => p.id));
  const issued: Prisma.OrderWhereInput = { status: "APPROVED", packageId: { in: [...limits.keys()] } };
  const paid: Prisma.OrderWhereInput = { ...issued, paymentMethod: { not: "ADMIN_GRANT" } };
  const quota = prisma.apiKey.fields.tokenQuota;
  const byStatus: Record<Status, Prisma.ApiKeyWhereInput> = {
    active: { deletedAt: null, enabled: true, isActive: true, expiresAt: { gt: now }, tokenUsed: { lt: quota } },
    depleted: { deletedAt: null, expiresAt: { gt: now }, tokenUsed: { gte: quota } },
    expired: { deletedAt: null, expiresAt: { lte: now } },
    deleted: { deletedAt: { not: null } },
  };

  // Satu baris per API key: perpanjangan memakai key yang sama.
  const where: Prisma.ApiKeyWhereInput = {
    billingMode: "TOKEN_PACKAGE",
    AND: [
      granted ? { orders: { some: issued, none: paid } } : { orders: { some: paid } },
      status ? byStatus[status] : {},
      q ? { OR: [
        { user: { email: { contains: q, mode: "insensitive" } } },
        { user: { name: { contains: q, mode: "insensitive" } } },
        { name: { contains: q, mode: "insensitive" } },
        { orders: { some: { id: q } } },
      ] } : {},
    ],
  };
  const count = await prisma.apiKey.count({ where });
  const pages = Math.max(1, Math.ceil(count / PAGE_SIZE));
  const page = Math.min(pages, Math.max(1, Math.floor(Number(params.page)) || 1));
  const keys = await prisma.apiKey.findMany({
    where,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: PAGE_SIZE,
    skip: (page - 1) * PAGE_SIZE,
    select: {
      id: true, userId: true, name: true, last4: true, enabled: true, isActive: true, deletedAt: true,
      expiresAt: true, tokenQuota: true, tokenUsed: true, createdAt: true,
      user: { select: { email: true, name: true } },
      orders: {
        where: issued, orderBy: { createdAt: "asc" },
        select: { id: true, packageId: true, amount: true, activatedAt: true, createdAt: true, paymentMethod: true, package: { select: { name: true } } },
      },
    },
  });
  const activity = await slotActivities(keys.filter(k => !k.deletedAt).map(k => passLiveKey(k.id)));

  function href(target: number, gifts = granted) {
    const query = new URLSearchParams();
    if (q) query.set("q", q);
    if (status) query.set("status", status);
    if (gifts) query.set("source", "grant");
    if (target > 1) query.set("page", String(target));
    return "/admin/token-pass" + (query.size ? "?" + query : "");
  }

  return (
    <div className="space-y-5 tabular-nums">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Token Pass</h1>
          <p className="mt-1 text-sm text-neutral-400">Lihat pembeli, sisa kuota, dan request yang sedang berjalan.</p>
        </div>
        <Link href="/admin/packages" className="rounded-lg border border-neutral-700 px-3 py-2 text-sm hover:bg-neutral-800">Kelola paket &amp; stok</Link>
      </header>
      <nav aria-label="Sumber Token Pass" className="flex gap-6 border-b border-white/10 text-sm">
        {[false, true].map(gifts => (
          <Link key={String(gifts)} href={href(1, gifts)} aria-current={granted === gifts ? "page" : undefined}
            className={"-mb-px border-b-2 py-3 font-medium " + (granted === gifts ? "border-[#ffb380] text-white" : "border-transparent text-zinc-400 hover:text-white")}>
            {gifts ? "Pemberian admin" : "Pembeli"}
          </Link>
        ))}
      </nav>
      <form method="get" className="flex flex-wrap items-center gap-2 text-sm">
        {granted && <input type="hidden" name="source" value="grant" />}
        <input type="search" key={q} defaultValue={q} name="q" maxLength={160} aria-label="Cari pembeli atau Token Pass"
          placeholder="Cari email, nama, paket, atau ID pesanan" className="h-10 min-w-0 flex-1 basis-72 rounded-lg border border-neutral-700 bg-neutral-900 px-3" />
        <select name="status" key={status} defaultValue={status} aria-label="Status Token Pass"
          className="h-10 rounded-lg border border-neutral-700 bg-neutral-900 px-3">
          <option value="">Semua status</option>
          {Object.entries(statuses).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
        <button className="h-10 cursor-pointer rounded-lg bg-neutral-100 px-4 font-medium text-neutral-950 hover:bg-white">Cari</button>
        {(q || status) && <Link href={granted ? "/admin/token-pass?source=grant" : "/admin/token-pass"} className="px-2 text-zinc-400 hover:text-white">Reset</Link>}
      </form>
      <div className="overflow-hidden rounded-xl border border-white/10 bg-neutral-900">
        <div className="overflow-x-auto">
          <table className="block w-full text-left text-sm lg:table">
            <thead className="hidden bg-white/[0.025] text-xs text-neutral-400 lg:table-header-group">
              <tr>{["Pengguna", "Token Pass", "Sisa token", "Masa aktif", "Tindakan"].map(title =>
                <th key={title} className="px-4 py-3 font-medium">{title}</th>)}</tr>
            </thead>
            <tbody className="block divide-y divide-white/10 lg:table-row-group">
              {keys.map(key => {
                const first = key.orders[0];
                const latest = key.orders[key.orders.length - 1];
                const name = key.name || first.package.name;
                const limit = limits.get(first.packageId);
                const remaining = key.tokenQuota > key.tokenUsed ? key.tokenQuota - key.tokenUsed : 0n;
                const expired = !!key.expiresAt && key.expiresAt <= now;
                const [label, color] = key.deletedAt ? ["Dihapus", "text-red-300"]
                  : expired ? ["Kedaluwarsa", "text-amber-300"]
                  : !key.enabled || !key.isActive ? ["Nonaktif", "text-neutral-400"]
                  : !remaining ? ["Kuota habis", "text-amber-300"]
                  : ["Aktif", "text-emerald-300"];
                const live = activity.get(passLiveKey(key.id));
                const running = live?.count ?? 0;
                const date = key.deletedAt ?? key.expiresAt;
                return (
                  <tr key={key.id} className="grid gap-3 p-4 hover:bg-white/[0.015] lg:table-row lg:[&>td]:px-4 lg:[&>td]:py-4">
                    <td className="min-w-0 lg:max-w-56">
                      <Link href={"/admin/wallets/" + key.userId} className="font-medium [overflow-wrap:anywhere] hover:underline">{key.user.email}</Link>
                      {key.user.name && <p className="mt-1 text-xs text-neutral-400 [overflow-wrap:anywhere]">{key.user.name}</p>}
                    </td>
                    <td className="min-w-0 lg:max-w-60">
                      <p className="font-medium [overflow-wrap:anywhere]">{name}</p>
                      <p className={"mt-1 text-xs " + (limit && running >= limit ? "text-amber-200" : "text-neutral-400")}>
                        {running || label === "Aktif" ? running + " / " + limit + " request aktif" : limit + " request bersamaan"}
                      </p>
                      <Link href={"/admin/orders/" + latest.id} className="mt-1 inline-block text-xs text-[#ffc59e] hover:underline">
                        {latest.paymentMethod === "ADMIN_GRANT" ? "Diberikan" : "Rp" + latest.amount.toLocaleString("id-ID")} · {formatPlanDate(latest.activatedAt ?? latest.createdAt)}
                      </Link>
                      {key.orders.length > 1 && <p className="mt-1 text-xs text-neutral-400">Diperpanjang {key.orders.length - 1} kali</p>}
                    </td>
                    <td>
                      <p className="font-medium"><span className="mr-2 text-xs text-neutral-400 lg:hidden">Sisa token</span>{remaining.toLocaleString("id-ID")}</p>
                      <p className="mt-1 text-xs text-neutral-400">dari {key.tokenQuota.toLocaleString("id-ID")}</p>
                    </td>
                    <td>
                      <span className={"text-xs font-semibold " + color}>{label}</span>
                      <p className="mt-1 text-xs whitespace-nowrap text-neutral-300">{date ? formatPlanDate(date) : "—"}</p>
                    </td>
                    <td>
                      {live && running > 0 ? (
                        <ResetRequests key={live.snapshot} endpoint={"/api/admin/token-pass/" + encodeURIComponent(key.id) + "/reset"}
                          email={key.user.email} plan={name} count={running} snapshot={live.snapshot}
                          note="Reset tidak mengubah masa aktif. Request yang sudah menjawab sebagian tetap memotong kuota." />
                      ) : <span className="text-xs text-neutral-500">Tidak ada request</span>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {!keys.length && <p className="p-8 text-center text-sm text-neutral-400">
          {q || status ? "Tidak ada hasil yang cocok. Coba ubah pencarian atau status." : granted ? "Belum ada Token Pass pemberian admin." : "Belum ada pembelian Token Pass yang dikonfirmasi."}
        </p>}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-neutral-400">
        <p>{count.toLocaleString("id-ID")} Token Pass · Halaman {page} dari {pages}</p>
        <div className="flex gap-4 text-white">
          {page > 1 && <Link href={href(page - 1)}>← Sebelumnya</Link>}
          {page < pages && <Link href={href(page + 1)}>Berikutnya →</Link>}
        </div>
      </div>
      <p className="text-xs text-neutral-400">
        Tambah masa aktif, tambah kuota, matikan, atau hapus lewat tabel Paket Aktif User di{" "}
        <Link href="/admin/packages" className="text-[#ffc59e] hover:underline">halaman Paket</Link>.
      </p>
    </div>
  );
}
