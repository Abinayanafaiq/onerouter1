import { Prisma } from "@prisma/client";
import { UNLIMITED, rentalSlots } from "./unlimited";

const capacityKey = (id: string) => "plan:capacity:" + id;

// Kapasitas tetap per plan. Package.stock hanya menyimpan sisa pada transaksi
// terakhir, jadi pembacaan stok Unlimited harus selalu menghitung masa aktif.
export async function savePlanCapacity(tx: Prisma.TransactionClient, id: string, capacity: number) {
  const key = capacityKey(id), value = String(capacity);
  await tx.setting.upsert({ where: { key }, create: { key, value }, update: { value } });
}

type RentalRow = {
  id: string;
  stock: number;
  capacity: string | null;
  reserved: number;
  released: number;
};

// Satu snapshot untuk katalog dan checkout. Pemberian admin tidak pernah
// memotong stok. Kunci yang dinonaktifkan sementara tetap punya masa sewa.
export async function planSlots(db: Prisma.TransactionClient, ids: string[], now = new Date()) {
  const slots = new Map<string, ReturnType<typeof rentalSlots>>();
  if (!ids.length) return slots;
  const rows = await db.$queryRaw<RentalRow[]>`
    SELECT p.id, p.stock, s.value AS capacity,
           COUNT(o.id)::int AS reserved,
           COUNT(o.id) FILTER (WHERE o.status = 'APPROVED' AND (
             k."deletedAt" IS NOT NULL OR
             COALESCE(k."expiresAt", o."expiresAt") <= (${now}::timestamptz AT TIME ZONE 'UTC')
           ))::int AS released
    FROM "Package" p
    LEFT JOIN "Setting" s ON s.key = ${capacityKey("")} || p.id
    LEFT JOIN "Order" o ON o."packageId" = p.id
      AND o."productTypeSnapshot" = ${UNLIMITED}
      AND o."paymentMethod" <> 'ADMIN_GRANT' AND o.status IN ('PENDING', 'APPROVED')
    LEFT JOIN "ApiKey" k ON k.id = o."apiKeyId"
    WHERE p."productType" = ${UNLIMITED} AND p.id IN (${Prisma.join(ids)})
    GROUP BY p.id, s.value
  `;
  for (const row of rows) {
    slots.set(row.id, rentalSlots(row.stock, row.capacity, row.reserved, row.released));
  }
  return slots;
}

// Kunci dulu, kemudian hitung ulang dalam statement baru agar transaksi yang
// baru selesai (termasuk checkout pengguna lain) sudah terlihat.
export async function lockPlanSlots(tx: Prisma.TransactionClient, id: string) {
  await tx.$queryRaw`SELECT id FROM "Package" WHERE id = ${id} FOR UPDATE`;
  const now = new Date();
  const slots = (await planSlots(tx, [id], now)).get(id);
  if (!slots) throw new Error("Plan Unlimited tidak ditemukan.");
  return { ...slots, now };
}
