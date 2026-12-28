import type { Package, Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { WALLET_TOPUP_PACKAGE_ID } from "./order-approval";
import { PLAN_EXTENSION, UNLIMITED } from "./unlimited";
import { lockPlanOwner, lockPlanSlots, savePlanCapacity } from "./plan-stock";
import { payableOrders } from "./pending-expiry";

export const PLAN_EXISTS = "Anda sudah memiliki plan aktif atau pesanan plan yang menunggu pembayaran.";
export const PENDING_EXISTS = "Kamu masih punya pesanan paket yang belum dibayar. Bayar atau batalkan dulu pesanan itu.";

export const PLAN_PENDING = "Kamu masih punya pesanan plan yang belum dibayar. Bayar atau batalkan dulu pesanan itu.";
export const PLAN_NOT_EXTENDABLE = "Plan ini sudah berakhir atau tidak bisa diperpanjang. Muat ulang halaman Beli Plan.";
const CONFLICTS = [PLAN_EXISTS, PENDING_EXISTS, PLAN_PENDING, PLAN_NOT_EXTENDABLE];

/** Penolakan yang bisa diselesaikan pembeli sendiri, bukan kesalahan server. */
export function isOrderConflict(e: unknown): e is Error {
  return e instanceof Error && CONFLICTS.includes(e.message);
}

export async function ensureSinglePlan(tx: Prisma.TransactionClient, userId: string, extendingOrderId?: string) {
  await lockPlanOwner(tx, userId);
  if (await hasCurrentPlan(tx, userId, extendingOrderId)) throw new Error(PLAN_EXISTS);
}

export async function hasCurrentPlan(tx: Prisma.TransactionClient, userId: string, extendingOrderId?: string) {
  return !!(await tx.order.findFirst({
    where: {
      userId,
      ...(extendingOrderId && { id: { not: extendingOrderId } }),
      OR: [
        // Perpanjangan yang belum dibayar bisa menghidupkan plan lama, jadi ikut
        // menahan pembelian baru. Perpanjangan oleh admin tidak terhalang.
        { status: "PENDING", productTypeSnapshot: extendingOrderId ? UNLIMITED : { in: [UNLIMITED, PLAN_EXTENSION] } },
        { status: "APPROVED", productTypeSnapshot: UNLIMITED, apiKey: { deletedAt: null, expiresAt: { gt: new Date() } } },
      ],
    },
    select: { id: true },
  }));
}

/** Pembelian atau perpanjangan plan yang masih menunggu dibayar. */
export async function hasPendingPlan(tx: Prisma.TransactionClient, userId: string) {
  return !!(await tx.order.findFirst({
    where: { userId, status: "PENDING", productTypeSnapshot: { in: [UNLIMITED, PLAN_EXTENSION] } },
    select: { id: true },
  }));
}

type PlanKey = { userId: string; apiKeyId: string; packageId: string };

/** Plan yang dibeli sendiri oleh akun ini dan masih berjalan. */
export async function findExtendablePlan(tx: Prisma.TransactionClient, { userId, apiKeyId, packageId }: PlanKey) {
  const order = await tx.order.findFirst({
    where: {
      userId, packageId, status: "APPROVED", productTypeSnapshot: UNLIMITED, paymentMethod: { not: "ADMIN_GRANT" },
      apiKey: {
        id: apiKeyId, userId, billingMode: UNLIMITED,
        deletedAt: null, enabled: true, isActive: true, expiresAt: { gt: new Date() },
      },
    },
    select: { apiKey: { select: { last4: true, expiresAt: true } } },
  });
  return order?.apiKey?.expiresAt ? { last4: order.apiKey.last4, expiresAt: order.apiKey.expiresAt } : null;
}

// Perpanjangan memakai slot yang sudah ditempati, jadi stok tidak dipotong.
export async function ensurePlanExtension(tx: Prisma.TransactionClient, plan: PlanKey) {
  await lockPlanOwner(tx, plan.userId);
  if (await hasPendingPlan(tx, plan.userId)) throw new Error(PLAN_PENDING);
  if (!(await findExtendablePlan(tx, plan))) throw new Error(PLAN_NOT_EXTENDABLE);
}

// Order paket (bukan plan) yang masih menunggu dibayar. Satu akun hanya boleh
// punya satu, supaya stok tidak bisa dihabiskan tanpa membayar.
export function findUnpaidPackageOrder(tx: Prisma.TransactionClient, userId: string) {
  return tx.order.findFirst({
    where: {
      ...payableOrders(), userId,
      packageId: { not: WALLET_TOPUP_PACKAGE_ID },
      productTypeSnapshot: { notIn: [UNLIMITED, PLAN_EXTENSION] },
    },
    orderBy: { createdAt: "desc" },
    select: { id: true, package: { select: { name: true } } },
  });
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
    if (data.productTypeSnapshot === PLAN_EXTENSION) {
      await ensurePlanExtension(tx, { userId: data.userId, apiKeyId: data.apiKeyId ?? "", packageId: pkg.id });
      return tx.order.create({ data });
    }
    if (pkg.productType === UNLIMITED) await ensureSinglePlan(tx, data.userId);
    else {
      await lockPlanOwner(tx, data.userId);
      if (await findUnpaidPackageOrder(tx, data.userId)) throw new Error(PENDING_EXISTS);
    }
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
      select: { packageId: true, paymentMethod: true, productTypeSnapshot: true },
    });
    const counts = new Map<string, number>();
    for (const { packageId, paymentMethod, productTypeSnapshot } of changed) {
      if (packageId !== WALLET_TOPUP_PACKAGE_ID && paymentMethod !== "ADMIN_GRANT" && productTypeSnapshot !== PLAN_EXTENSION) counts.set(packageId, (counts.get(packageId) ?? 0) + 1);
    }
    for (const [id, increment] of [...counts].sort()) {
      await tx.package.update({ where: { id }, data: { stock: { increment } } });
    }
    return { count: changed.length };
  });
}
