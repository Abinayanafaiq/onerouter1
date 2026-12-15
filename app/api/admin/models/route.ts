import { auth } from "@/app/lib/auth";
import { prisma } from "@/app/lib/prisma";
import { checkRateLimit } from "@/app/lib/rate-limit";
import { writeAuditLog } from "@/app/lib/audit-log";
import { parsePaygModel } from "@/app/lib/payg-model-input";

function failure(error: string, status: number) {
  return Response.json({ success: false, error }, { status });
}

export async function POST(request: Request) {
  try {
    const session = await auth();
    if (!session?.user) return failure("Silakan masuk terlebih dahulu.", 401);
    if (session.user.role !== "ADMIN") return failure("Hanya admin yang dapat menambah model.", 403);

    const limit = checkRateLimit(`admin-payg-models:${session.user.id}`, 20);
    if (!limit.allowed) {
      return Response.json(
        { success: false, error: "Terlalu banyak permintaan. Coba lagi sebentar." },
        { status: 429, headers: { "Retry-After": String(limit.retryAfter) } },
      );
    }

    const parsed = parsePaygModel(await request.json().catch(() => null));
    if (!parsed.data) return failure(parsed.error, 400);

    // resolveModel also accepts existing master IDs as aliases.
    const alias = await prisma.aIModel.findFirst({
      where: { masterId: parsed.data.modelId },
      select: { modelId: true },
    });
    if (alias) return failure(`ID publik sudah digunakan oleh model ${alias.modelId}.`, 409);

    const created = await prisma.aIModel.create({
      data: parsed.data,
      select: { id: true, modelId: true, enabled: true },
    });
    await writeAuditLog({ actorUserId: session.user.id, action: "payg-model.create", target: created.id });
    return Response.json({ success: true, model: created }, { status: 201 });
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === "P2002") {
      return failure("ID publik sudah terdaftar. Gunakan ID lain atau edit model yang ada.", 409);
    }
    console.error("[admin/models POST]", error);
    return failure("Gagal menyimpan model PAYG.", 500);
  }
}
