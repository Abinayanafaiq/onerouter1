import { NextResponse } from "next/server";
import { passError, planError, planLimits, saveAgentic, savePlanLimit } from "@/app/lib/plan-settings";
import { TOKEN_PASS } from "@/app/lib/unlimited";
import { lockPlanSlots, savePlanCapacity } from "@/app/lib/plan-stock";
import { auth } from "@/app/lib/auth";
import { prisma } from "@/app/lib/prisma";
import { writeAuditLog } from "@/app/lib/audit-log";
import { checkRateLimit } from "@/app/lib/rate-limit";

export const dynamic = "force-dynamic";

const ADMIN_MUTATION_LIMIT = 20;
const CAPACITY_ERROR = "Kapasitas tidak boleh kurang dari jumlah sewa aktif dan pesanan yang menunggu pembayaran.";
const PENDING_MODELS = "Tunggu pembayaran plan yang masih diproses sebelum mengganti daftar model.";

const PRODUCT_TYPES = ["LEGACY", "TOKEN_PACKAGE", "UNLIMITED"] as const;

export async function POST(request: Request) {
  try {
    const session = await auth();
    if (!session?.user) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }
    if (session.user?.role !== "ADMIN") {
      return NextResponse.json({ success: false, error: "Forbidden" }, { status: 403 });
    }

    const actorId = (session.user as { id?: string }).id ?? null;

    const rl = checkRateLimit(`admin-packages:${actorId ?? "anon"}`, ADMIN_MUTATION_LIMIT);
    if (!rl.allowed) {
      return NextResponse.json(
        { success: false, error: "Rate limit exceeded for admin mutations" },
        { status: 429, headers: { "Retry-After": String(rl.retryAfter) } },
      );
    }

    const body = (await request.json()) as {
      id: string;
      name?: string;
      description?: string | null;
      concurrency?: number;
      tokenQuota?: string | number;
      stock?: number;
      isPromo?: boolean;
      agentic?: boolean;
      isActive?: boolean;
      price?: number;
      toksPrice?: number | null;
      durationDays?: number;
      sort?: number;
      productType?: string;
      allowedModels?: unknown;
    };

    const { id } = body;
    const existing = await prisma.package.findUnique({ where: { id } });
    if (!existing) return NextResponse.json({ success: false, error: "Paket tidak ditemukan" }, { status: 404 });
    const plan = existing.productType === "UNLIMITED";
    const savedLimit = plan || existing.productType === "TOKEN_PACKAGE" ? (await planLimits([id])).get(id) : undefined;
    const pass = !plan && savedLimit !== undefined;
    // Mengubah paket yang sudah terjual menjadi Token Pass (atau sebaliknya)
    // akan mengubah hak pembeli lama, jadi tipenya tetap seperti saat dibuat.
    if (body.productType !== undefined && (body.productType === TOKEN_PASS) !== pass) {
      return NextResponse.json({ success: false, error: "Buat produk baru untuk mengganti tipe Token Pass." }, { status: 400 });
    }
    if (pass) delete body.productType;
    if (body.productType !== undefined && (body.productType === "UNLIMITED") !== plan) {
      return NextResponse.json({ success: false, error: "Buat produk baru untuk mengganti tipe plan." }, { status: 400 });
    }

    const data: Record<string, unknown> = {};

    if (typeof body.name === "string") {
      const name = body.name.trim();
      if (!name) {
        return NextResponse.json({ success: false, error: "Nama paket tidak boleh kosong" }, { status: 400 });
      }
      data.name = name;
    }

    if (body.description !== undefined) {
      data.description = (typeof body.description === "string" ? body.description.trim() : "") || null;
    }

    if (body.tokenQuota !== undefined && body.tokenQuota !== null && body.tokenQuota !== "") {
      // Toleran terhadap pemisah ribuan ala Indonesia ("10.000.000" / "10,000,000").
      const tokenQuotaStr =
        typeof body.tokenQuota === "number"
          ? String(Math.trunc(body.tokenQuota))
          : body.tokenQuota.replace(/[.,\s_]/g, "");
      let tokenQuota: bigint;
      try {
        tokenQuota = BigInt(tokenQuotaStr);
      } catch {
        return NextResponse.json(
          { success: false, error: "Token quota harus berupa angka bulat" },
          { status: 400 },
        );
      }
      if (tokenQuota < 0) {
        return NextResponse.json({ success: false, error: "Token quota tidak valid" }, { status: 400 });
      }
      data.tokenQuota = tokenQuota;
    }

    if (typeof body.stock === "number") {
      data.stock = Math.max(0, Math.floor(body.stock));
    }
    if (body.isPromo !== undefined) {
      if (typeof body.isPromo !== "boolean") {
        return NextResponse.json({ success: false, error: "Status promo tidak valid" }, { status: 400 });
      }
      data.isPromo = body.isPromo;
    }

    if (body.agentic !== undefined && typeof body.agentic !== "boolean") {
      return NextResponse.json({ success: false, error: "Status khusus agentic tidak valid" }, { status: 400 });
    }
    const agentic = plan ? undefined : body.agentic;

    if (typeof body.isActive === "boolean") {
      data.isActive = body.isActive;
    }

    if (typeof body.price === "number") {
      if (!Number.isFinite(body.price) || body.price < 0) {
        return NextResponse.json({ success: false, error: "Harga tidak valid" }, { status: 400 });
      }
      data.price = Math.floor(body.price);
    }

    // Harga TOKS: null = pembelian via saldo TOKS dimatikan untuk paket ini.
    if (body.toksPrice !== undefined) {
      if (body.toksPrice === null) {
        data.toksPrice = null;
      } else if (typeof body.toksPrice === "number") {
        if (!Number.isFinite(body.toksPrice) || body.toksPrice <= 0) {
          return NextResponse.json(
            { success: false, error: "Harga TOKS harus lebih dari 0 (atau kosong untuk menonaktifkan)" },
            { status: 400 },
          );
        }
        data.toksPrice = Math.floor(body.toksPrice);
      } else {
        return NextResponse.json({ success: false, error: "Harga TOKS tidak valid" }, { status: 400 });
      }
    }

    if (typeof body.durationDays === "number") {
      const durationDays = Math.floor(body.durationDays);
      if (!(durationDays > 0)) {
        return NextResponse.json({ success: false, error: "Durasi hari tidak valid" }, { status: 400 });
      }
      data.durationDays = durationDays;
    }

    if (typeof body.sort === "number") {
      data.sort = Math.floor(body.sort);
    }

    if (body.productType !== undefined) {
      if (!(PRODUCT_TYPES as readonly string[]).includes(body.productType)) {
        return NextResponse.json({ success: false, error: "Tipe produk tidak valid" }, { status: 400 });
      }
      data.productType = body.productType;
    }

    if (body.allowedModels !== undefined) {
      if (!Array.isArray(body.allowedModels) || body.allowedModels.some((m) => typeof m !== "string")) {
        return NextResponse.json(
          { success: false, error: "allowedModels harus berupa array string" },
          { status: 400 },
        );
      }
      data.allowedModels = (body.allowedModels as string[]).map((m) => m.trim()).filter(Boolean);
    }

    if (Object.keys(data).length === 0 && !((plan || pass) && body.concurrency !== undefined) && agentic === undefined) {
      return NextResponse.json({ success: false, error: "Tidak ada perubahan" }, { status: 400 });
    }

    if (plan) {
      const limit = body.concurrency === undefined ? savedLimit : body.concurrency;
      const models = (data.allowedModels as string[] | undefined) ?? existing.allowedModels;
      const error = await planError(limit, models, body.price ?? existing.price, body.durationDays ?? existing.durationDays, body.isActive !== false);
      if (error) return NextResponse.json({ success: false, error }, { status: 400 });
      data.tokenQuota = 0n;
      data.isPromo = false;
    }
    if (pass) {
      const error = await passError(
        (data.tokenQuota as bigint | undefined) ?? existing.tokenQuota,
        body.concurrency ?? savedLimit,
        (data.allowedModels as string[] | undefined) ?? existing.allowedModels,
        body.price ?? existing.price, body.durationDays ?? existing.durationDays, body.isActive !== false,
      );
      if (error) return NextResponse.json({ success: false, error }, { status: 400 });
    }
    try {
      await prisma.$transaction(async (tx) => {
        if (plan && typeof data.stock === "number") {
          const capacity = data.stock;
          const slots = await lockPlanSlots(tx, id);
          if (capacity < slots.occupied) throw new Error(CAPACITY_ERROR);
          await savePlanCapacity(tx, id, capacity);
          data.stock = capacity - slots.occupied;
        }
        await tx.package.update({ where: { id }, data });
        // Kunci baris produk sudah diambil oleh UPDATE, sama seperti claimStock.
        // Jangan sampai model yang dibayar berubah sebelum kunci diterbitkan.
        if (plan && data.allowedModels && JSON.stringify(data.allowedModels) !== JSON.stringify(existing.allowedModels)) {
          const pending = await tx.order.findFirst({ where: { packageId: id, status: "PENDING" }, select: { id: true } });
          if (pending) throw new Error(PENDING_MODELS);
        }
        if ((plan || pass) && body.concurrency !== undefined) await savePlanLimit(tx, id, body.concurrency);
        if (agentic !== undefined) await saveAgentic(tx, id, agentic);
      });
    } catch (e) {
      if (e instanceof Error && (e.message === PENDING_MODELS || e.message === CAPACITY_ERROR)) {
        return NextResponse.json({ success: false, error: e.message }, { status: 409 });
      }
      if (
        typeof e === "object" &&
        e !== null &&
        "code" in e &&
        (e as { code: string }).code === "P2025"
      ) {
        return NextResponse.json({ success: false, error: "Paket tidak ditemukan" }, { status: 404 });
      }
      throw e;
    }

    await writeAuditLog({ actorUserId: actorId, action: "package.update", target: id });

    return NextResponse.json({ success: true });
  } catch (e) {
    console.error("[admin/packages/update] exception:", e);
    return NextResponse.json({ success: false, error: "Internal error" }, { status: 500 });
  }
}
