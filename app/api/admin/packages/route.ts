import { savePlanCapacity } from "@/app/lib/plan-stock";
import { NextResponse } from "next/server";
import { passError, planError, saveAgentic, savePlanLimit } from "@/app/lib/plan-settings";
import { TOKEN_PASS } from "@/app/lib/unlimited";
import { auth } from "@/app/lib/auth";
import { prisma } from "@/app/lib/prisma";
import { writeAuditLog } from "@/app/lib/audit-log";
import { checkRateLimit } from "@/app/lib/rate-limit";

export const dynamic = "force-dynamic";

const ADMIN_MUTATION_LIMIT = 20;

const PRODUCT_TYPES = ["LEGACY", "TOKEN_PACKAGE", "UNLIMITED"] as const;
type ProductType = (typeof PRODUCT_TYPES)[number];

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
      name?: string;
      description?: string | null;
      concurrency?: number;
      tokenQuota?: string | number;
      price?: number;
      toksPrice?: number | null;
      durationDays?: number;
      sort?: number;
      stock?: number;
      isPromo?: boolean;
      agentic?: boolean;
      productType?: string;
      isActive?: boolean;
      allowedModels?: unknown;
    };

    const name = body.name?.trim();
    if (!name) {
      return NextResponse.json({ success: false, error: "Nama paket wajib diisi" }, { status: 400 });
    }

    // Token Pass disimpan sebagai paket token dengan batas konkuren sendiri.
    const pass = body.productType === TOKEN_PASS;
    if (pass) body.productType = "TOKEN_PACKAGE";
    if (body.productType !== undefined && !(PRODUCT_TYPES as readonly string[]).includes(body.productType)) {
      return NextResponse.json({ success: false, error: "Tipe produk tidak valid" }, { status: 400 });
    }
    const tokenQuotaRaw = body.productType === "UNLIMITED" ? 0 : body.tokenQuota;
    if (tokenQuotaRaw === undefined || tokenQuotaRaw === null || tokenQuotaRaw === "") {
      return NextResponse.json({ success: false, error: "Token quota wajib diisi" }, { status: 400 });
    }
    // Toleran terhadap pemisah ribuan ala Indonesia ("10.000.000" / "10,000,000").
    const tokenQuotaStr =
      typeof tokenQuotaRaw === "number"
        ? String(Math.trunc(tokenQuotaRaw))
        : tokenQuotaRaw.replace(/[.,\s_]/g, "");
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

    const price = Math.floor(Number(body.price));
    if (!Number.isFinite(price) || price < 0) {
      return NextResponse.json({ success: false, error: "Harga tidak valid" }, { status: 400 });
    }

    // Harga TOKS opsional: null/absen = pembelian via saldo TOKS nonaktif.
    let toksPrice: number | null = null;
    if (body.toksPrice !== undefined && body.toksPrice !== null) {
      const parsed = Math.floor(Number(body.toksPrice));
      if (!Number.isFinite(parsed) || parsed <= 0) {
        return NextResponse.json(
          { success: false, error: "Harga TOKS harus lebih dari 0 (atau kosong untuk menonaktifkan)" },
          { status: 400 },
        );
      }
      toksPrice = parsed;
    }

    const durationDays = Math.floor(Number(body.durationDays) || 14);
    if (!(durationDays > 0)) {
      return NextResponse.json({ success: false, error: "Durasi hari tidak valid" }, { status: 400 });
    }

    const productType: ProductType =
      (PRODUCT_TYPES as readonly string[]).includes(body.productType ?? "")
        ? (body.productType as ProductType)
        : "TOKEN_PACKAGE";

    const sort = Math.floor(Number(body.sort) || 0);
    const stock = Math.max(0, Math.floor(Number(body.stock) || 0));
    const isActive = body.isActive !== false;
    if (body.isPromo !== undefined && typeof body.isPromo !== "boolean") {
      return NextResponse.json({ success: false, error: "Status promo tidak valid" }, { status: 400 });
    }

    if (body.agentic !== undefined && typeof body.agentic !== "boolean") {
      return NextResponse.json({ success: false, error: "Status khusus agentic tidak valid" }, { status: 400 });
    }

    // Model khusus: array modelId yang boleh dipakai key paket ini.
    // Kosong = semua model paket boleh.
    let allowedModels: string[] = [];
    if (body.allowedModels !== undefined) {
      if (!Array.isArray(body.allowedModels) || body.allowedModels.some((m) => typeof m !== "string")) {
        return NextResponse.json(
          { success: false, error: "allowedModels harus berupa array string" },
          { status: 400 },
        );
      }
      allowedModels = (body.allowedModels as string[]).map((m) => m.trim()).filter(Boolean);
    }

    if (productType === "UNLIMITED") {
      const error = await planError(body.concurrency, allowedModels, body.price, body.durationDays);
      if (error) return NextResponse.json({ success: false, error }, { status: 400 });
    }

    if (pass) {
      const error = await passError(tokenQuota, body.concurrency, allowedModels, body.price, body.durationDays);
      if (error) return NextResponse.json({ success: false, error }, { status: 400 });
    }

    const created = await prisma.$transaction(async (tx) => {
      const pkg = await tx.package.create({
        data: {
          name,
          description: body.description?.trim() || null,
          tokenQuota,
          price,
          toksPrice,
          durationDays,
          sort,
          stock,
          isPromo: productType !== "UNLIMITED" && body.isPromo === true,
          productType,
          isActive,
          allowedModels,
        },
      });
      if (productType === "UNLIMITED") {
        await savePlanLimit(tx, pkg.id, body.concurrency!);
        await savePlanCapacity(tx, pkg.id, stock);
      }
      if (pass) await savePlanLimit(tx, pkg.id, body.concurrency!);
      if (productType !== "UNLIMITED" && body.agentic) await saveAgentic(tx, pkg.id, true);
      return pkg;
    });

    await writeAuditLog({ actorUserId: actorId, action: "package.create", target: created.id });

    return NextResponse.json({
      success: true,
      // tokenQuota adalah BigInt — wajib di-string-kan, kalau tidak
      // JSON.stringify throw dan request sukses terlihat sebagai error 500.
      package: { ...created, tokenQuota: created.tokenQuota.toString() },
    });
  } catch (e) {
    console.error("[admin/packages POST] exception:", e);
    return NextResponse.json({ success: false, error: "Internal error" }, { status: 500 });
  }
}
