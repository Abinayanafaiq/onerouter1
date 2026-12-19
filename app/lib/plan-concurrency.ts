import { randomUUID } from "node:crypto";
import { prisma } from "./prisma";
import type { LiveRequestContext } from "./live-metrics";
import { planLimitKey, validConcurrency, UNLIMITED } from "./unlimited";

const LEASE_MS = 120_000;

// Satu baris sementara per pembeli dan plan, dipakai lintas proses VPS.
// Upsert dengan UPDATE mengambil row lock sampai transaksi singkat selesai.
// Tidak menahan koneksi DB selama inferensi. Hanya ID slot acak dan waktu kedaluwarsa.
async function changeSlots(key: string, id: string, action: "take" | "refresh" | "release", limit = 0) {
  return prisma.$transaction(async tx => {
    const row = await tx.setting.upsert({
      where: { key }, create: { key, value: "{}" }, update: { updatedAt: new Date() },
      select: { value: true },
    });
    const now = Date.now();
    const slots: Record<string, number> = JSON.parse(row.value);
    for (const [slot, expiry] of Object.entries(slots)) {
      if (expiry <= now) delete slots[slot];
    }
    const active = Object.keys(slots).length;
    if (action === "take" && active >= limit) return { ok: false as const, active };
    if (action === "refresh" && !slots[id]) {
      if (!active) await tx.setting.delete({ where: { key } });
      return { ok: false as const, active };
    }
    if (action === "release") delete slots[id];
    else slots[id] = now + LEASE_MS;
    if (Object.keys(slots).length) {
      await tx.setting.update({ where: { key }, data: { value: JSON.stringify(slots) } });
    } else {
      await tx.setting.delete({ where: { key } });
    }
    return { ok: true as const };
  });
}

export async function acquirePlanSlot(apiKey: { id: string; userId: string }, live: LiveRequestContext) {
  const order = await prisma.order.findFirst({
    where: { userId: apiKey.userId, apiKeyId: apiKey.id, status: "APPROVED", productTypeSnapshot: UNLIMITED },
    select: { packageId: true },
  });
  if (!order) return null;
  const config = await prisma.setting.findUnique({ where: { key: planLimitKey(order.packageId) } });
  const limit = Number(config?.value);
  if (!validConcurrency(limit)) return null;
  const key = "plan:live:" + apiKey.userId + ":" + order.packageId;
  const id = randomUUID();
  const result = await changeSlots(key, id, "take", limit);
  if (!result.ok) return { ...result, limit };

  const abort = new AbortController();
  // Proses yang mati tidak meninggalkan slot permanen. Putus upstream bila
  // heartbeat gagal agar request tidak berjalan di luar batas.
  const heartbeat = setInterval(async () => {
    try {
      if (!(await changeSlots(key, id, "refresh")).ok) abort.abort();
    } catch {
      abort.abort();
    }
  }, LEASE_MS / 3);
  heartbeat.unref();
  live.onDone(() => {
    clearInterval(heartbeat);
    abort.abort();
    void changeSlots(key, id, "release").catch(() => console.error("[plan] Gagal melepas slot"));
  });
  return { ok: true as const, signal: abort.signal };
}

export async function recordPlanTokens(id: string, total: number) {
  if (total <= 0) return;
  await prisma.apiKey.update({
    where: { id, billingMode: UNLIMITED },
    data: { tokenUsed: { increment: BigInt(total) } },
    select: { id: true },
  });
}
