import { auth } from "@/app/lib/auth";
import { planActivity, planLiveKey } from "@/app/lib/plan-concurrency";
import { prisma } from "@/app/lib/prisma";
import { checkRateLimit } from "@/app/lib/rate-limit";
import { UNLIMITED } from "@/app/lib/unlimited";

function error(message: string, status: number) {
  return Response.json({ success: false, error: message }, { status });
}

export async function POST(request: Request, { params }: { params: Promise<{ orderId: string }> }) {
  const session = await auth();
  const actorUserId = session?.user?.id;
  if (!actorUserId) return error("Silakan masuk kembali.", 401);
  if (session.user.role !== "ADMIN") return error("Akses khusus admin.", 403);
  if (!checkRateLimit("admin-unlimited-reset:" + actorUserId, 20).allowed) {
    return error("Terlalu banyak permintaan. Coba lagi nanti.", 429);
  }

  const body = await request.json().catch(() => null);
  if (typeof body?.snapshot !== "string" || !/^[a-f0-9]{64}$/.test(body.snapshot)) {
    return error("Data request tidak valid. Muat ulang halaman.", 400);
  }
  const { orderId } = await params;
  try {
    return await prisma.$transaction(async tx => {
      const order = await tx.order.findFirst({
        where: {
          id: orderId, productTypeSnapshot: UNLIMITED, status: "APPROVED",
          apiKey: { billingMode: UNLIMITED, deletedAt: null, isActive: true, enabled: true, expiresAt: { gt: new Date() } },
        },
        select: { userId: true, packageId: true, apiKey: { select: { userId: true } } },
      });
      if (!order || order.apiKey?.userId !== order.userId) return error("Plan aktif tidak ditemukan.", 404);

      const key = planLiveKey(order.userId, order.packageId);
      // Kunci baris yang sama dengan take/refresh/release sampai audit tersimpan.
      const [row] = await tx.$queryRaw<{ value: string }[]>`
        SELECT "value" FROM "Setting" WHERE "key" = ${key} FOR UPDATE
      `;
      const activity = row && planActivity(row.value);
      if (!activity?.count || activity.snapshot !== body.snapshot) {
        return error("Request aktif sudah berubah. Muat ulang dan periksa lagi sebelum reset.", 409);
      }
      await tx.setting.delete({ where: { key } });
      await tx.auditLog.create({
        data: { actorUserId, action: "unlimited.resetConcurrency", target: orderId + " (" + activity.count + " request)" },
      });
      return Response.json({ success: true, released: activity.count });
    });
  } catch (err) {
    console.error("[admin/unlimited] gagal mereset slot request", err);
    return error("Gagal mereset slot request. Periksa kembali status plan.", 500);
  }
}
