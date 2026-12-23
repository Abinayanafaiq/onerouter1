import { PLAN_EXISTS, createPackageOrder, cancelPending } from "@/app/lib/package-orders";
import { NextResponse } from "next/server";
import { auth } from "@/app/lib/auth";
import { prisma } from "@/app/lib/prisma";
import { findPackage } from "@/app/lib/packages";
import { validateRenewalKey } from "@/app/lib/package-renewal";
import { createPayment, isSumopodConfigured } from "@/app/lib/sumopod";
import { PLAN_PAYMENT_HOURS } from "@/app/lib/pending-expiry";
import { checkOrderCreateLimit, orderCreateRateLimitResponse } from "@/app/lib/rate-limit";
import { getSiteUrl } from "@/app/lib/site";
import { INVALID_WHATSAPP_ERROR } from "@/app/lib/whatsapp";
import { resolveWhatsApp } from "@/app/lib/whatsapp-server";

export async function POST(request: Request) {
  try {
    const session = await auth();
    if (!session?.user) {
      return NextResponse.json({ success: false, error: "Harap login" }, { status: 401 });
    }

    const userId = (session.user as { id: string }).id;
    const rl = checkOrderCreateLimit(userId);
    if (!rl.allowed) {
      return orderCreateRateLimitResponse(rl);
    }
    const body = (await request.json()) as {
      packageId: string;
      whatsapp?: string;
      renewApiKeyId?: string;
    };

    if (!body.packageId) {
      return NextResponse.json({ success: false, error: "Package ID diperlukan" }, { status: 400 });
    }

    // Kosong → pakai nomor yang sudah pernah diisi user.
    const wa = await resolveWhatsApp(userId, body.whatsapp);
    const whatsapp = wa.whatsapp;
    if (!whatsapp) {
      return NextResponse.json(
        { success: false, error: wa.provided ? INVALID_WHATSAPP_ERROR : "Nomor WhatsApp wajib diisi" },
        { status: 400 },
      );
    }

    const pkg = await findPackage(body.packageId);
    if (!pkg) {
      return NextResponse.json({ success: false, error: "Paket tidak ditemukan" }, { status: 404 });
    }

    // Renew: perpanjang key paket lama (apiKeyId terisi sejak order dibuat).
    // Tidak menerbitkan key baru, tapi tetap memeriksa & mengurangi stok
    // seperti pembelian baru.
    const renewApiKeyId =
      typeof body.renewApiKeyId === "string" && body.renewApiKeyId.trim()
        ? body.renewApiKeyId.trim()
        : null;
    if (renewApiKeyId) {
      if (pkg.productType !== "TOKEN_PACKAGE") {
        return NextResponse.json(
          { success: false, error: "Hanya paket token yang bisa diperpanjang" },
          { status: 400 },
        );
      }
      const renewal = await validateRenewalKey({
        userId,
        apiKeyId: renewApiKeyId,
        packageId: body.packageId,
      });
      if (!renewal.ok) {
        return NextResponse.json({ success: false, error: renewal.error }, { status: 400 });
      }
    }
    if (pkg.stock <= 0) {
      return NextResponse.json({ success: false, error: "Stok habis" }, { status: 400 });
    }

    if (!(await isSumopodConfigured())) {
      return NextResponse.json(
        { success: false, error: "Pembayaran QRIS belum dikonfigurasi admin. Hubungi admin." },
        { status: 503 },
      );
    }

    const order = await createPackageOrder(pkg, {
      userId,
      packageId: body.packageId,
      amount: pkg.price,
      whatsapp,
      paymentMethod: "SUMOPOD",
      status: "PENDING",
      apiKeyId: renewApiKeyId,
      productTypeSnapshot: pkg.productType,
      tokenQuotaSnapshot: pkg.tokenQuota,
      durationHoursSnapshot: pkg.durationDays * 24,
    });
    if (!order) return NextResponse.json({ success: false, error: "Stok habis atau paket berubah. Muat ulang halaman." }, { status: 409 });

    if (wa.shouldSave) {
      await prisma.user.update({
        where: { id: userId },
        data: { whatsapp },
      }).catch(() => {});
    }

    const createResult = await createPayment({
      orderId: order.id,
      amount: pkg.price,
      // Order plan menahan slot sewa, jadi waktu bayarnya lebih pendek.
      ...(pkg.productType === "UNLIMITED" && { expiresInHours: PLAN_PAYMENT_HOURS }),
      successReturnUrl: `${getSiteUrl()}/dashboard${pkg.productType === "UNLIMITED" ? "/beli-plan" : ""}`,
      cancelReturnUrl: `${getSiteUrl()}${pkg.productType === "UNLIMITED" ? "/dashboard/beli-plan" : "/pricing"}`,
    });

    if (!createResult.ok) {
      await cancelPending({ id: order.id }, createResult.error);
      return NextResponse.json({ success: false, error: createResult.error }, { status: 502 });
    }

    const expiredAt = createResult.payment.expires_at
      ? new Date(createResult.payment.expires_at)
      : null;

    await prisma.order.update({
      where: { id: order.id },
      data: {
        sumopodPaymentId: createResult.payment.payment_id,
        sumopodExpiredAt: expiredAt,
      },
    });

    return NextResponse.json({
      success: true,
      orderId: order.id,
      checkoutLink: createResult.payment.payment_link_url,
      // Sumopod membebankan fee di atas nominal: customer membayar
      // amount + fee, merchant menerima net sebesar harga paket.
      totalPayment: createResult.payment.amount,
      expiredAt: expiredAt?.toISOString() ?? null,
    });
  } catch (e) {
    if (e instanceof Error && e.message === PLAN_EXISTS) {
      return NextResponse.json({ success: false, error: PLAN_EXISTS }, { status: 409 });
    }
    console.error("[sumopod/create] exception:", e);
    return NextResponse.json({ success: false, error: "Internal server error" }, { status: 500 });
  }
}
