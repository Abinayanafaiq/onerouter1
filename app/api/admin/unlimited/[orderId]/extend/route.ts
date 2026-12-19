import { auth } from "@/app/lib/auth";
import { prisma } from "@/app/lib/prisma";
import { checkRateLimit } from "@/app/lib/rate-limit";
import { ensureSinglePlan, PLAN_EXISTS } from "@/app/lib/package-orders";
import { lockPlanSlots, savePlanCapacity } from "@/app/lib/plan-stock";
import { extendedExpiry, extensionHours, UNLIMITED } from "@/app/lib/unlimited";

const stale = "Masa aktif sudah berubah. Muat ulang halaman sebelum mencoba lagi.";

function error(message: string, status: number) {
  return Response.json({ success: false, error: message }, { status });
}

export async function PATCH(request: Request, { params }: { params: Promise<{ orderId: string }> }) {
  const session = await auth();
  const actorUserId = session?.user?.id;
  if (!actorUserId) return error("Silakan masuk kembali.", 401);
  if (session.user.role !== "ADMIN") return error("Akses khusus admin.", 403);
  const limit = checkRateLimit("admin-unlimited:" + actorUserId, 20);
  if (!limit.allowed) return error("Terlalu banyak permintaan. Coba lagi nanti.", 429);

  const body = await request.json().catch(() => null);
  const hours = extensionHours(body?.amount, body?.unit);
  if (!hours || typeof body?.expectedExpiresAt !== "string") {
    return error("Masukkan durasi positif dalam jam atau hari dan waktu berakhir saat ini.", 400);
  }
  const { orderId } = await params;
  try {
    return await prisma.$transaction(async tx => {
      const order = await tx.order.findFirst({
        where: { id: orderId, productTypeSnapshot: UNLIMITED, status: "APPROVED" },
        select: {
          userId: true, packageId: true, paymentMethod: true,
          apiKey: { select: {
            id: true, userId: true, billingMode: true, expiresAt: true,
            enabled: true, isActive: true, deletedAt: true, allowedModels: true,
          } },
        },
      });
      const key = order?.apiKey;
      if (!order || !key || key.userId !== order.userId || key.billingMode !== UNLIMITED) {
        return error("Pembelian plan Unlimited tidak ditemukan.", 404);
      }
      if (!key.enabled || !key.isActive || key.deletedAt || !key.expiresAt || !key.allowedModels.length) {
        return error("Kunci plan tidak aktif atau tidak lengkap.", 409);
      }
      if (body.expectedExpiresAt !== key.expiresAt.toISOString()) return error(stale, 409);

      // Gunakan kunci baris yang sama dengan checkout agar plan lama tidak
      // bisa aktif kembali bersamaan dengan pembelian baru.
      await ensureSinglePlan(tx, order.userId, orderId);
      const slots = order.paymentMethod === "ADMIN_GRANT" ? null : await lockPlanSlots(tx, order.packageId);
      const now = slots?.now ?? new Date();
      const needsSlot = slots && key.expiresAt <= now;
      if (slots && needsSlot && !slots.available) {
        return error("Semua slot plan sudah terisi. Plan kedaluwarsa ini belum bisa diaktifkan kembali.", 409);
      }
      const expiresAt = extendedExpiry(key.expiresAt, hours, now);
      const result = await tx.apiKey.updateMany({
        where: {
          id: key.id, userId: order.userId, billingMode: UNLIMITED,
          expiresAt: key.expiresAt, deletedAt: null, enabled: true, isActive: true,
        },
        data: { expiresAt },
      });
      if (!result.count) return error(stale, 409);
      if (slots && needsSlot) {
        if (slots.legacy) await savePlanCapacity(tx, order.packageId, slots.capacity);
        await tx.package.update({ where: { id: order.packageId }, data: { stock: slots.available - 1 } });
      }
      await tx.order.update({
        where: { id: orderId, status: "APPROVED", apiKeyId: key.id, productTypeSnapshot: UNLIMITED },
        data: { expiresAt },
      });
      await tx.auditLog.create({
        data: {
          actorUserId, action: "unlimited.extend",
          target: orderId + " (+" + hours + " jam, " + key.expiresAt.toISOString() + " → " + expiresAt.toISOString() + ")",
        },
      });
      return Response.json({ success: true, expiresAt: expiresAt.toISOString() });
    });
  } catch (err) {
    if (err instanceof Error && err.message === PLAN_EXISTS) {
      return error("Akun sudah memiliki plan lain yang aktif atau menunggu pembayaran.", 409);
    }
    console.error("[admin/unlimited/extend] gagal memperpanjang plan", err);
    return error("Gagal memperpanjang plan. Muat ulang untuk memeriksa masa aktif.", 500);
  }
}
