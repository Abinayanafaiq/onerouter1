import type { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { agenticKey, planLimitKey, validConcurrency } from "./unlimited";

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

/** Paket yang ditandai admin khusus agentic coding. Tanpa penanda = bebas dipakai. */
export async function agenticPackages(ids: string[]) {
  if (!ids.length) return new Set<string>();
  const rows = await prisma.setting.findMany({
    where: { key: { in: ids.map(agenticKey) } }, select: { key: true, value: true },
  });
  return new Set(rows.filter(row => row.value === "1").map(row => row.key.slice(agenticKey("").length)));
}

export async function saveAgentic(tx: Prisma.TransactionClient, id: string, on: boolean) {
  const key = agenticKey(id), value = on ? "1" : "0";
  await tx.setting.upsert({ where: { key }, create: { key, value }, update: { value } });
}

export async function planError(limit: unknown, models: string[], price: unknown, days: unknown, checkEnabled = true, label = "plan") {
  if (!validConcurrency(limit)) return "Batas request bersamaan harus 1–1.000.";
  if (typeof price !== "number" || !Number.isInteger(price) || price <= 0) return `Harga ${label} harus lebih dari nol.`;
  if (typeof days !== "number" || !Number.isInteger(days) || days <= 0 || days > 36500) return `Masa aktif ${label} tidak valid.`;
  if (!models.length) return `Pilih minimal satu model aktif untuk ${label}.`;
  if (!checkEnabled) return null;
  const count = await prisma.packageModel.count({ where: { enabled: true, modelId: { in: models } } });
  if (count !== models.length) return `Periksa model ${label}. Ada model nonaktif, tidak dikenal, atau duplikat.`;
  return null;
}

export async function passError(quota: bigint, ...args: [limit: unknown, models: string[], price: unknown, days: unknown, checkEnabled?: boolean]) {
  if (quota <= 0n) return "Kuota Token Pass harus lebih dari nol.";
  const [limit, models, price, days, checkEnabled] = args;
  return planError(limit, models, price, days, checkEnabled, "Token Pass");
}
