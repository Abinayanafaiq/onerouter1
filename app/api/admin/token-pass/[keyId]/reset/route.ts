import { auth } from "@/app/lib/auth";
import { passLiveKey, resetSlots } from "@/app/lib/plan-concurrency";
import { prisma } from "@/app/lib/prisma";
import { checkRateLimit } from "@/app/lib/rate-limit";

function error(message: string, status: number) {
  return Response.json({ success: false, error: message }, { status });
}

/** Bebaskan slot request macet pada satu API key Token Pass. Kuota dan masa aktif tidak berubah. */
export async function POST(request: Request, { params }: { params: Promise<{ keyId: string }> }) {
  const session = await auth();
  const actorUserId = session?.user?.id;
  if (!actorUserId) return error("Silakan masuk kembali.", 401);
  if (session.user.role !== "ADMIN") return error("Akses khusus admin.", 403);
  if (!checkRateLimit("admin-token-pass-reset:" + actorUserId, 20).allowed) {
    return error("Terlalu banyak permintaan. Coba lagi nanti.", 429);
  }

  const body = await request.json().catch(() => null);
  if (typeof body?.snapshot !== "string" || !/^[a-f0-9]{64}$/.test(body.snapshot)) {
    return error("Data request tidak valid. Muat ulang halaman.", 400);
  }
  const { keyId } = await params;
  try {
    return await prisma.$transaction(async tx => {
      const key = await tx.apiKey.findFirst({
        where: { id: keyId, billingMode: "TOKEN_PACKAGE", deletedAt: null },
        select: { id: true },
      });
      if (!key) return error("Token Pass tidak ditemukan.", 404);
      // Slot "pass:live" hanya pernah dibuat untuk Token Pass.
      const released = await resetSlots(tx, passLiveKey(key.id), body.snapshot, {
        actorUserId, action: "tokenPass.resetConcurrency", target: key.id,
      });
      if (!released) {
        return error("Request aktif sudah berubah. Muat ulang dan periksa lagi sebelum reset.", 409);
      }
      return Response.json({ success: true, released });
    });
  } catch (err) {
    console.error("[admin/token-pass] gagal mereset slot request", err);
    return error("Gagal mereset slot request. Periksa kembali status Token Pass.", 500);
  }
}
