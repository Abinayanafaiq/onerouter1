import type { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { planLimitKey, validConcurrency } from "./unlimited";

export async function planLimits(ids: string[]) {
  const limits = new Map<string, number>();
  if (!ids.length) return limits;
  const rows = await prisma.setting.findMany({
    where: { key: { in: ids.map(planLimitKey) } }, select: { key: true, value: true },
  });
  for (const row of rows) {
    const limit = Number(row.value);
    if (validConcurrency(limit)) limits.set(row.key.slice(planLimitKey("").length), limit);
  }
  return limits;
}

export async function savePlanLimit(tx: Prisma.TransactionClient, id: string, limit: number) {
  if (!validConcurrency(limit)) throw new Error("Batas plan tidak valid");
  const key = planLimitKey(id), value = String(limit);
  await tx.setting.upsert({ where: { key }, create: { key, value }, update: { value } });
}

export async function planError(limit: unknown, models: string[], price: unknown, days: unknown, checkEnabled = true) {
  if (!validConcurrency(limit)) return "Batas request bersamaan harus 1–1.000.";
  if (typeof price !== "number" || !Number.isInteger(price) || price <= 0) return "Harga plan harus lebih dari nol.";
  if (typeof days !== "number" || !Number.isInteger(days) || days <= 0 || days > 36500) return "Masa aktif plan tidak valid.";
  if (!models.length) return "Pilih minimal satu model aktif untuk plan.";
  if (!checkEnabled) return null;
  const count = await prisma.packageModel.count({ where: { enabled: true, modelId: { in: models } } });
  if (count !== models.length) return "Periksa model plan. Ada model nonaktif, tidak dikenal, atau duplikat.";
  return null;
}
