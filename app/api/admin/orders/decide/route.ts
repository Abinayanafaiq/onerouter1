import { cancelPending } from "@/app/lib/package-orders";
import { NextResponse } from "next/server";
import { auth } from "@/app/lib/auth";
import { prisma } from "@/app/lib/prisma";
import { approvePaidOrder } from "@/app/lib/order-approval";
import { canAdminCancel } from "@/app/lib/pending-expiry";
import { writeAuditLog } from "@/app/lib/audit-log";

export async function POST(request: Request) {
  try {
    const session = await auth();
    if (!session?.user) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }
    if (session.user?.role !== "ADMIN") {
      return NextResponse.json({ success: false, error: "Forbidden" }, { status: 403 });
    }

    const body = (await request.json()) as {
      orderId: string;
      packageId: string;
      userId: string;
      action: "approve" | "reject" | "cancel";
      note: string;
      masterApiKey?: string;
    };

    const { orderId, action, note, masterApiKey } = body;

    const order = await prisma.order.findUnique({ where: { id: orderId } });
    if (!order) {
      return NextResponse.json({ success: false, error: "Order tidak ditemukan" }, { status: 404 });
    }

    if (order.status !== "PENDING") {
      return NextResponse.json({ success: false, error: "Order sudah diproses" }, { status: 400 });
    }

    if (action === "cancel") {
      if (!canAdminCancel(order)) {
        return NextResponse.json(
          { success: false, error: "Order TOKS tidak bisa dibatalkan di sini karena saldo pembeli sudah terpotong." },
          { status: 400 },
        );
      }
      const { count } = await cancelPending({ id: orderId }, note || "Dibatalkan admin");
      // Pembayaran bisa masuk tepat sebelum admin menekan tombol.
      if (!count) {
        return NextResponse.json({ success: false, error: "Order sudah diproses" }, { status: 409 });
      }
      await writeAuditLog({
        actorUserId: (session.user as { id?: string }).id ?? null,
        action: "order.cancel",
        target: orderId,
      });
      return NextResponse.json({ success: true });
    }

    if (action === "reject") {
      // Idempotent reject: only flip PENDING -> REJECTED.
      await cancelPending({ id: orderId }, note || "Ditolak admin", "REJECTED");
      return NextResponse.json({ success: true });
    }

    const result = await approvePaidOrder(orderId, "persetujuan admin");
    if (!result.ok) {
      return NextResponse.json({ success: false, error: result.error }, { status: 400 });
    }
    if (note) {
      await prisma.order.update({ where: { id: orderId }, data: { adminNote: note } });
    }
    return NextResponse.json({ success: true, alreadyProcessed: result.alreadyProcessed });
  } catch (e) {
    console.error("[admin/decide] exception:", e);
    return NextResponse.json({ success: false, error: "Internal error" }, { status: 500 });
  }
}
