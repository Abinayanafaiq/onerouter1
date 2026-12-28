import { auth } from "@/app/lib/auth";
import { lockPlanOwner, lockPlanSlots, planSlots, savePlanCapacity } from "@/app/lib/plan-stock";
import { prisma } from "@/app/lib/prisma";
import { checkRateLimit } from "@/app/lib/rate-limit";
import { PLAN_EXTENSION, UNLIMITED } from "@/app/lib/unlimited";

function error(message: string, status: number) {
  return Response.json({ success: false, error: message }, { status });
}

const stale = "Plan sudah berubah atau dihapus. Muat ulang halaman untuk memeriksa statusnya.";

export async function DELETE(request: Request, { params }: { params: Promise<{ orderId: string }> }) {
  const session = await auth();
  const actorUserId = session?.user?.id;
  if (!actorUserId) return error("Silakan masuk kembali.", 401);
  if (session.user.role !== "ADMIN") return error("Akses khusus admin.", 403);
  if (!checkRateLimit("admin-unlimited-delete:" + actorUserId, 20).allowed) {
    return error("Terlalu banyak permintaan. Coba lagi nanti.", 429);
  }
  const body = await request.json().catch(() => null);
  const confirmEmail = typeof body?.confirmEmail === "string" ? body.confirmEmail.trim().toLowerCase() : "";
  if (!confirmEmail || typeof body?.expectedExpiresAt !== "string") {
    return error("Konfirmasi email dan masa aktif plan diperlukan.", 400);
  }
  const { orderId } = await params;
  try {
    return await prisma.$transaction(async tx => {
      const where = { id: orderId, productTypeSnapshot: UNLIMITED, status: "APPROVED" };
      const order = await tx.order.findFirst({
        where,
        select: {
          userId: true, packageId: true, paymentMethod: true,
          apiKey: { select: { id: true, userId: true, billingMode: true, deletedAt: true, expiresAt: true } },
        },
      });
      const key = order?.apiKey;
      if (!order || !key || key.userId !== order.userId || key.billingMode !== UNLIMITED) {
        return error("Plan Unlimited pengguna tidak ditemukan.", 404);
      }
      if (key.deletedAt || key.expiresAt?.toISOString() !== body.expectedExpiresAt) return error(stale, 409);

      // Urutan kunci sama dengan checkout dan perpanjangan. Penghapusan plan
      // lama tidak boleh memengaruhi plan baru yang dibeli pemiliknya.
      const { userId, packageId, paymentMethod } = order;
      await lockPlanOwner(tx, userId);
      const owner = await tx.user.findUnique({ where: { id: userId }, select: { email: true } });
      if (!owner || owner.email.toLowerCase() !== confirmEmail) return error("Email pemilik plan tidak cocok.", 400);
      const slots = paymentMethod === "ADMIN_GRANT" ? null : await lockPlanSlots(tx, packageId);
      // Perpanjangan yang belum dibayar ikut batal. Kalau tetap dibayar, webhook
      // menandainya untuk ditindaklanjuti dan plan ini tidak hidup lagi.
      await tx.order.updateMany({
        where: { apiKeyId: key.id, status: "PENDING", productTypeSnapshot: PLAN_EXTENSION },
        data: { status: "CANCELLED", adminNote: "Plan dihapus admin" },
      });
      const deleted = await tx.apiKey.updateMany({
        where: {
          id: key.id, userId, billingMode: UNLIMITED, deletedAt: null, expiresAt: key.expiresAt,
          orders: { some: { ...where, userId, packageId, paymentMethod } },
        },
        data: { enabled: false, isActive: false, deletedAt: slots?.now ?? new Date() },
      });
      if (!deleted.count) throw new Error(stale);

      let released = false;
      if (slots) {
        if (slots.legacy) await savePlanCapacity(tx, packageId, slots.capacity);
        // Sewa yang sudah berakhir dihitung bebas sejak sebelum dihapus.
        const after = (await planSlots(tx, [packageId], slots.now)).get(packageId);
        if (!after) throw new Error("Kapasitas plan tidak ditemukan.");
        released = after.available > slots.available;
        await tx.package.update({ where: { id: packageId }, data: { stock: after.available } });
      }
      await tx.auditLog.create({
        data: {
          actorUserId, action: "unlimited.delete",
          target: orderId + " (user " + userId + ", slot kembali " + Number(released) + ")",
        },
      });
      return Response.json({ success: true, released });
    });
  } catch (err) {
    if (err instanceof Error && err.message === stale) return error(stale, 409);
    console.error("[admin/unlimited] gagal menghapus plan", err);
    return error("Gagal menghapus plan. Muat ulang untuk memeriksa statusnya.", 500);
  }
}
