import type { Prisma } from "@prisma/client";

// Order yang belum dibayar menahan stok, jadi link QRIS-nya dibuat pendek.
// Order baru dibatalkan SETELAH link mati: selama link masih hidup, pembeli
// masih bisa membayar order yang sudah kita batalkan.
export const ORDER_PAYMENT_HOURS = 1;
export const DEFAULT_PAYMENT_HOURS = 24;

// Jeda untuk webhook pembayaran yang masuk tepat di akhir masa berlaku.
export const PAYMENT_GRACE_MS = 5 * 60_000;

// Order paket yang lebih tua dari ini tidak dibatalkan otomatis. Stoknya bisa
// saja sudah disetel ulang admin, jadi jangan sampai melonjak tiba-tiba.
const PACKAGE_CLEANUP_MS = 48 * 3_600_000;

/** Awal catatan admin untuk order yang dibayar setelah dibatalkan. */
export const PAID_LATE = "SUDAH DIBAYAR";

/**
 * Order yang boleh dibatalkan admin. TOKS dikecualikan: saldonya sudah
 * terpotong saat checkout, dan pembatalan biasa tidak mengembalikannya.
 */
export function canAdminCancel(order: { status: string; paymentMethod: string }) {
  return order.status === "PENDING" && order.paymentMethod !== "TOKS";
}

/** Pembayaran lewat link yang boleh dibatalkan sendiri oleh pembeli. */
export const LINK_PAYMENTS = ["SUMOPOD", "PAKASIR"];

export function canBuyerCancel(order: { status: string; paymentMethod: string }) {
  return order.status === "PENDING" && LINK_PAYMENTS.includes(order.paymentMethod);
}

/** Link yang berakhir sebelum waktu ini aman dianggap tidak dibayar. */
export function paymentCutoff(now = Date.now()) {
  return new Date(now - PAYMENT_GRACE_MS);
}

// Masa berlaku tidak tercatat: pakai batas terpanjang dari link lama.
function unknownExpiryCutoff(now: number) {
  return new Date(paymentCutoff(now).getTime() - DEFAULT_PAYMENT_HOURS * 3_600_000);
}

/** Order yang link pembayarannya masih bisa dibayar. */
export function payableOrders(now = Date.now()): Prisma.OrderWhereInput {
  const cutoff = paymentCutoff(now);
  return {
    status: "PENDING",
    paymentMethod: { in: LINK_PAYMENTS },
    OR: [
      { sumopodExpiredAt: { gte: cutoff } },
      { pakasirExpiredAt: { gte: cutoff } },
      { sumopodExpiredAt: null, pakasirExpiredAt: null, createdAt: { gte: unknownExpiryCutoff(now) } },
    ],
  };
}

/**
 * Order plan dan paket via Sumopod yang tidak dibayar sampai link-nya mati.
 * Top up tidak ikut: productTypeSnapshot-nya kosong dan tidak menahan stok.
 */
export function expiredOrders(now = Date.now()): Prisma.OrderWhereInput {
  return {
    paymentMethod: "SUMOPOD",
    AND: [
      {
        OR: [
          { productTypeSnapshot: { in: ["UNLIMITED", "UNLIMITED_EXTEND"] } },
          { productTypeSnapshot: { not: null }, createdAt: { gte: new Date(now - PACKAGE_CLEANUP_MS) } },
        ],
      },
      {
        OR: [
          { sumopodExpiredAt: { lt: paymentCutoff(now) } },
          { sumopodExpiredAt: null, createdAt: { lt: unknownExpiryCutoff(now) } },
        ],
      },
    ],
  };
}
