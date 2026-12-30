import { Link } from "@/i18n/navigation";
import { agenticPackages, planLimits } from "@/app/lib/plan-settings";
import { planSlots } from "@/app/lib/plan-stock";
import { TOKEN_PASS } from "@/app/lib/unlimited";
import { prisma } from "@/app/lib/prisma";
import { requireAdmin } from "@/app/lib/admin-guard";
import { listUserTokenPackages } from "@/app/lib/admin-api-keys";
import { PackagesManager } from "./packages-manager";
import { UserPackagesTable } from "./user-packages-table";

export const dynamic = "force-dynamic";

export default async function AdminPackagesPage() {
  await requireAdmin();
  const [packages, userPackages, packageModels] = await Promise.all([
    prisma.package.findMany({
      orderBy: { sort: "asc" },
    }),
    listUserTokenPackages(),
    prisma.packageModel.findMany({
      where: { enabled: true },
      orderBy: [{ sort: "asc" }, { name: "asc" }],
      select: { modelId: true },
    }),
  ]);

  const ids = packages.filter(p => p.productType === "UNLIMITED").map(p => p.id);
  const allIds = packages.map(p => p.id);
  const [limits, slots, agentic] = await Promise.all([planLimits(allIds), planSlots(prisma, ids), agenticPackages(allIds)]);
  const data = packages.map((p) => ({
    id: p.id,
    concurrency: limits.get(p.id),
    name: p.name,
    description: p.description,
    tokenQuota: p.tokenQuota.toString(),
    price: p.price,
    toksPrice: p.toksPrice,
    durationDays: p.durationDays,
    sort: p.sort,
    stock: slots.get(p.id)?.available ?? p.stock,
    capacity: slots.get(p.id)?.capacity,
    inferredCapacity: slots.get(p.id)?.legacy,
    isPromo: p.isPromo,
    agentic: agentic.has(p.id),
    productType: p.productType === "TOKEN_PACKAGE" && limits.has(p.id) ? TOKEN_PASS : p.productType,
    isActive: p.isActive,
    allowedModels: p.allowedModels,
  }));

  return (
    <div className="space-y-10">
      <div className="space-y-4 max-w-3xl">
        <div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h1 className="text-xl font-bold text-neutral-100">Paket, plan &amp; stok</h1>
            <div className="flex flex-wrap gap-x-5 gap-y-1">
              <Link href="/admin/unlimited" className="text-sm font-medium text-[#ffb380] hover:underline">Pembeli Unlimited →</Link>
              <Link href="/admin/token-pass" className="text-sm font-medium text-[#ffb380] hover:underline">Pembeli Token Pass →</Link>
            </div>
          </div>
          <p className="text-xs text-neutral-500 mt-0.5">
            Tambah, edit, atau hapus paket. Paket yang sudah punya pesanan tidak bisa dihapus — nonaktifkan saja.
          </p>
        </div>
        <PackagesManager packages={data} availableModels={packageModels.map((m) => m.modelId)} />
      </div>

      <div className="space-y-4">
        <div>
          <h2 className="text-xl font-bold text-neutral-100">Paket Aktif User</h2>
          <p className="text-xs text-neutral-500 mt-0.5">
            Semua API key paket token yang pernah diterbitkan, beserta sisa kuota dan masa aktifnya.
          </p>
        </div>
        <UserPackagesTable packages={userPackages.packages} summary={userPackages.summary} />
      </div>
    </div>
  );
}
