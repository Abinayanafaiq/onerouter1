import { prisma } from "@/app/lib/prisma";
import { requireAdmin } from "@/app/lib/admin-guard";
import { Link } from "@/i18n/navigation";
import { PLAN_EXTENSION } from "@/app/lib/unlimited";
import { canAdminCancel, PAID_LATE } from "@/app/lib/pending-expiry";
import { CancelOrder } from "./cancel-order";

export default async function AdminOrdersPage() {
  await requireAdmin();
  const orders = await prisma.order.findMany({
    include: { user: true, package: true },
    orderBy: { createdAt: "desc" },
  });

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold text-neutral-100">Orders</h1>
      <div className="border border-neutral-800 rounded-lg divide-y divide-neutral-800 bg-neutral-900">
        {orders.map((o) => (
          <div key={o.id} className="flex items-center hover:bg-neutral-800/50 transition">
          <Link
            href={`/admin/orders/${o.id}`}
            className="p-3 flex min-w-0 flex-1 flex-col sm:flex-row sm:items-center justify-between gap-2"
          >
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-medium text-sm text-neutral-200">{o.user.email}</span>
                <span className="text-sm text-neutral-500">·</span>
                <span className="text-sm text-neutral-300">{o.productTypeSnapshot === PLAN_EXTENSION && "Perpanjangan "}{o.package.name}</span>
                <StatusPill status={o.status} />
                {o.adminNote?.startsWith(PAID_LATE) && (
                  <span className="rounded-full bg-red-500/15 px-2 py-0.5 text-[10px] font-medium text-red-400">Sudah dibayar, perlu ditindak</span>
                )}
              </div>
              <div className="text-xs text-neutral-500 mt-1">
                Rp{o.amount.toLocaleString("id-ID")} · {o.paymentMethod} · {o.createdAt.toLocaleDateString("id-ID")}
                {o.cryptoChain && ` · ${o.cryptoChain}`}
              </div>
            </div>
            <span className="text-xs text-neutral-500 shrink-0">Detail →</span>
          </Link>
          {canAdminCancel(o) && (
            <div className="shrink-0 pr-3">
              <CancelOrder orderId={o.id} email={o.user.email} packageName={o.package.name}
                amount={o.amount} hasProof={!!o.paymentProof} />
            </div>
          )}
          </div>
        ))}
      </div>
    </div>
  );
}

function StatusPill({ status }: { status: string }) {
  const map: Record<string, string> = {
    PENDING: "bg-yellow-500/15 text-yellow-400",
    APPROVED: "bg-green-500/15 text-green-400",
    REJECTED: "bg-red-500/15 text-red-400",
    CANCELLED: "bg-neutral-700 text-neutral-400",
  };
  const label: Record<string, string> = {
    PENDING: "Pending",
    APPROVED: "Approved",
    REJECTED: "Rejected",
    CANCELLED: "Cancelled",
  };
  return (
    <span className={`text-[10px] px-2 py-0.5 rounded-full font-medium ${map[status] || ""}`}>
      {label[status] || status}
    </span>
  );
}
