import { NextResponse } from "next/server";
import { auth } from "@/app/lib/auth";
import { prisma } from "@/app/lib/prisma";
import { cancelPending } from "@/app/lib/package-orders";
import { WALLET_TOPUP_PACKAGE_ID } from "@/app/lib/order-approval";
import { cancelTransaction } from "@/app/lib/pakasir";
import { canBuyerCancel } from "@/app/lib/pending-expiry";
import { checkRateLimit } from "@/app/lib/rate-limit";

const error = (message: string, status: number) =>
  NextResponse.json({ success: false, error: message }, { status });

/** Pembeli membatalkan order paket atau plan miliknya yang belum dibayar. */
export async function POST(request: Request) {
  try {
    const session = await auth();
    const userId = session?.user?.id;
    if (!userId) return error("Harap login", 401);
    if (!checkRateLimit("order-cancel:" + userId, 10).allowed) {
      return error("Terlalu banyak permintaan. Coba lagi sebentar.", 429);
    }

    const body = await request.json().catch(() => null);
    const orderId = body?.orderId;
    if (typeof orderId !== "string" || !orderId) return error("Pesanan tidak ditemukan", 404);

    const order = await prisma.order.findFirst({
      where: { id: orderId, userId, packageId: { not: WALLET_TOPUP_PACKAGE_ID } },
      select: { id: true, status: true, paymentMethod: true, pakasirPaymentNumber: true },
    });
    if (!order) return error("Pesanan tidak ditemukan", 404);
    if (!canBuyerCancel(order)) return error("Pesanan ini sudah tidak bisa dibatalkan.", 409);

    // Pakasir bisa menutup transaksinya. Kalau gagal (misalnya sudah dibayar),
    // order dibiarkan. Sumopod tidak punya API pembatalan, jadi pembayaran yang
    // telanjur masuk ditandai oleh webhook-nya.
    if (order.paymentMethod === "PAKASIR" && order.pakasirPaymentNumber) {
      const closed = await cancelTransaction({ txnId: order.pakasirPaymentNumber });
      if (!closed.ok) return error("Pesanan belum bisa dibatalkan. Coba lagi sebentar.", 502);
    }

    // Kalau webhook pembayaran lebih dulu selesai, count bernilai 0.
    const { count } = await cancelPending({ id: order.id, userId }, "Dibatalkan pembeli");
    if (!count) return error("Pesanan ini sudah tidak bisa dibatalkan.", 409);
    return NextResponse.json({ success: true });
  } catch (e) {
    console.error("[orders/cancel] exception:", e);
    return error("Pesanan belum dibatalkan. Coba lagi.", 500);
  }
}
