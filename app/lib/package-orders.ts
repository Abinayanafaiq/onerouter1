import type { Package, Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { WALLET_TOPUP_PACKAGE_ID } from "./order-approval";
import { UNLIMITED } from "./unlimited";
import { lockPlanSlots, savePlanCapacity } from "./plan-stock";

export const PLAN_EXISTS = "Anda sudah memiliki plan aktif atau pesanan plan yang menunggu pembayaran.";

// Kunci baris pemilik, bukan produk. Dua checkout untuk plan berbeda
// dari akun yang sama tetap harus antre. Persetujuan mengubah status
// dan memasang apiKeyId dalam satu transaksi sehingga tidak ada celah.
export async function lockPlanOwner(tx: Prisma.TransactionClient, userId: string) {
  await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${userId} FOR UPDATE`;
}

export async function ensureSinglePlan(tx: Prisma.TransactionClient, userId: string, extendingOrderId?: string) {
  await lockPlanOwner(tx, userId);
  if (await hasCurrentPlan(tx, userId, extendingOrderId)) throw new Error(PLAN_EXISTS);
}

export async function hasCurrentPlan(tx: Prisma.TransactionClient, userId: string, extendingOrderId?: string) {
  return !!(await tx.order.findFirst({
    where: {
      userId, productTypeSnapshot: UNLIMITED,
      ...(extendingOrderId && { id: { not: extendingOrderId } }),
      OR: [
        { status: "PENDING" },
        { status: "APPROVED", apiKey: { deletedAt: null, expiresAt: { gt: new Date() } } },
      ],
    },
    select: { id: true },
  }));
}

export async function claimStock(tx: Prisma.TransactionClient, pkg: Package) {
  const slots = pkg.productType === UNLIMITED ? await lockPlanSlots(tx, pkg.id) : null;
  if (slots && !slots.available) return false;
  const result = await tx.package.updateMany({
    where: {
      id: pkg.id, isActive: true, productType: pkg.productType,
      price: pkg.price, toksPrice: pkg.toksPrice, durationDays: pkg.durationDays,
      ...(slots ? { allowedModels: { equals: pkg.allowedModels } } : { stock: { gt: 0 } }),
    },
    data: { stock: slots ? slots.available - 1 : { decrement: 1 } },
  });
  if (result.count && slots?.legacy) await savePlanCapacity(tx, pkg.id, slots.capacity);
  return result.count === 1;
}

export function createPackageOrder(pkg: Package, data: Prisma.OrderUncheckedCreateInput) {
  return prisma.$transaction(async tx => {
    if (pkg.productType === UNLIMITED) await ensureSinglePlan(tx, data.userId);
    if (!(await claimStock(tx, pkg))) return null;
    return tx.order.create({ data });
  });
}

// Webhook dan polling dapat membatalkan order yang sama. Kembalikan stok
// hanya untuk order yang benar-benar berpindah dari PENDING di transaksi ini.
export async function cancelPending(
  where: Prisma.OrderWhereInput,
  adminNote?: string,
  status: "CANCELLED" | "REJECTED" = "CANCELLED",
) {
  return prisma.$transaction(async tx => {
    const changed = await tx.order.updateManyAndReturn({
      where: { ...where, status: "PENDING" },
      data: { status, adminNote },
      select: { packageId: true, paymentMethod: true },
    });
    const counts = new Map<string, number>();
    for (const { packageId, paymentMethod } of changed) {
      if (packageId !== WALLET_TOPUP_PACKAGE_ID && paymentMethod !== "ADMIN_GRANT") counts.set(packageId, (counts.get(packageId) ?? 0) + 1);
    }
    for (const [id, increment] of [...counts].sort()) {
      await tx.package.update({ where: { id }, data: { stock: { increment } } });
    }
    return { count: changed.length };
  });
}
