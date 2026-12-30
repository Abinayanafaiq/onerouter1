export const MAX_EXTENSION_DAYS = 3650;

export function rentalSlots(stock: number, savedCapacity: string | null, reserved: number, released: number) {
  // Versi lama memotong stok setiap pembelian dan belum pernah mengembalikan
  // sewa yang berakhir. Pulihkan kapasitas awal sampai pertama kali disimpan.
  const capacity = savedCapacity === null ? stock + reserved : Number(savedCapacity);
  if (!Number.isSafeInteger(capacity) || capacity < 0) throw new Error("Kapasitas plan tidak valid.");
  const occupied = reserved - released;
  return { capacity, occupied, available: Math.max(0, capacity - occupied), legacy: savedCapacity === null };
}

export function extensionHours(amount: unknown, unit: unknown): number | null {
  if (typeof amount !== "number" || !Number.isSafeInteger(amount) || amount <= 0) return null;
  if (unit !== "hours" && unit !== "days") return null;
  const hours = unit === "days" ? amount * 24 : amount;
  return hours <= MAX_EXTENSION_DAYS * 24 ? hours : null;
}

export function extendedExpiry(previous: Date, hours: number, now: Date) {
  return new Date(Math.max(previous.getTime(), now.getTime()) + hours * 3_600_000);
}

/**
 * Masa aktif paket token setelah diperpanjang: penuh sejak pembayaran
 * dikonfirmasi, sisa waktu lama tidak ditambahkan. Tidak pernah lebih pendek
 * dari masa aktif yang sudah dimiliki, misalnya karena ditambah admin.
 */
export function renewedExpiry(previous: Date | null, hours: number, now: Date) {
  return new Date(Math.max(previous?.getTime() ?? 0, now.getTime() + hours * 3_600_000));
}

export function formatPlanDate(date: Date) {
  return date.toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Jakarta" }) + " WIB";
}

// Batas konkuren mengikuti konfigurasi plan. Kunci tetap membawa masa aktif
// dan daftar model miliknya sendiri. Tidak ada kuota atau biaya per request.
export const UNLIMITED = "UNLIMITED";

// Perpanjangan harian yang dibayar pemilik plan. Tipe order-nya dibedakan
// supaya tidak dihitung sebagai slot sewa baru.
export const PLAN_EXTENSION = "UNLIMITED_EXTEND";
const EXTENSION_HOURS = 24;

type Priced = { productType: string; price: number; toksPrice: number | null; durationDays: number };

/** Yang dibayar dan didapat pembeli. Perpanjangan plan selalu satu hari dengan harga per hari. */
export function orderTerms(pkg: Priced, renewing: boolean) {
  if (pkg.productType !== UNLIMITED || !renewing) {
    return { productType: pkg.productType, price: pkg.price, toksPrice: pkg.toksPrice, hours: pkg.durationDays * 24 };
  }
  // Plan lebih dari sehari dibagi rata lalu dibulatkan ke atas.
  const perDay = (total: number, step: number) => Math.min(total, Math.ceil(total / pkg.durationDays / step) * step);
  return {
    productType: PLAN_EXTENSION,
    price: perDay(pkg.price, 100),
    toksPrice: pkg.toksPrice && perDay(pkg.toksPrice, 1),
    hours: EXTENSION_HOURS,
  };
}

export const planLimitKey = (id: string) => "plan:limit:" + id;
/** Penanda paket yang hanya untuk agentic coding / cache hit tinggi. */
export const agenticKey = (id: string) => "plan:agentic:" + id;

// Token Pass = paket token (kuota, masa aktif, stok) dengan batas request
// bersamaan sendiri. Di database tipenya tetap TOKEN_PACKAGE dan batasnya
// disimpan di Setting (planLimitKey), jadi tagihan, checkout, dan perpanjangan
// memakai alur paket token. Nilai ini hanya dipakai form dan API admin.
export const TOKEN_PASS = "TOKEN_PASS";

export function validConcurrency(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 1000;
}

export function hasPlanAccess(key: {
  expiresAt: Date | null; allowedModels: string[]; deletedAt: Date | null;
}, now = new Date()) {
  return !key.deletedAt && !!key.expiresAt && key.expiresAt > now && key.allowedModels.length > 0;
}

// Total kumulatif SSE, bukan jumlah setiap chunk. Cache sudah termasuk input.
export function usageAccumulator() {
  let input = 0, output = 0, total = 0;
  const tokens = (n: unknown) => typeof n === "number" && Number.isSafeInteger(n) && n > 0 ? n : 0;
  return {
    add(usage: unknown) {
      if (!usage || typeof usage !== "object") return;
      const u = usage as Record<string, unknown>;
      input = Math.max(input, tokens(u.prompt_tokens ?? u.input_tokens));
      output = Math.max(output, tokens(u.completion_tokens ?? u.output_tokens));
      total = Math.max(total, tokens(u.total_tokens));
    },
    total: () => total || input + output,
  };
}
