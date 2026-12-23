import type { Prisma } from "@prisma/client";

// Order Unlimited yang belum dibayar menahan slot sewa, jadi link QRIS-nya
// dibuat pendek. Order baru dibatalkan SETELAH link mati: selama link masih
// hidup, pembeli masih bisa membayar order yang sudah kita batalkan.
export const PLAN_PAYMENT_HOURS = 1;
export const DEFAULT_PAYMENT_HOURS = 24;

// Jeda untuk webhook pembayaran yang masuk tepat di akhir masa berlaku.
export const PAYMENT_GRACE_MS = 5 * 60_000;

/**
 * Order yang boleh dibatalkan admin. TOKS dikecualikan: saldonya sudah
 * terpotong saat checkout, dan pembatalan biasa tidak mengembalikannya.
 */
export function canAdminCancel(order: { status: string; paymentMethod: string }) {
  return order.status === "PENDING" && order.paymentMethod !== "TOKS";
}

/** Link yang berakhir sebelum waktu ini aman dianggap tidak dibayar. */
export function paymentCutoff(now = Date.now()) {
  return new Date(now - PAYMENT_GRACE_MS);
}

/** Order plan Unlimited via Sumopod yang tidak dibayar sampai link-nya mati. */
export function expiredPlanOrders(now = Date.now()): Prisma.OrderWhereInput {
  const cutoff = paymentCutoff(now);
  return {
    productTypeSnapshot: "UNLIMITED",
    paymentMethod: "SUMOPOD",
    OR: [
      { sumopodExpiredAt: { lt: cutoff } },
      // Masa berlaku tidak tercatat: pakai batas terpanjang dari link lama.
      { sumopodExpiredAt: null, createdAt: { lt: new Date(cutoff.getTime() - DEFAULT_PAYMENT_HOURS * 3_600_000) } },
    ],
  };
}
