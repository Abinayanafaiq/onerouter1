import { createHash, randomUUID } from "node:crypto";
import { prisma } from "./prisma";
import type { LiveRequestContext } from "./live-metrics";
import { planLimitKey, validConcurrency, UNLIMITED } from "./unlimited";

const LEASE_MS = 120_000;
const STREAM_IDLE_MS = 120_000;
const NON_STREAM_TIMEOUT_MS = 300_000;

export const planLiveKey = (userId: string, packageId: string) => "plan:live:" + userId + ":" + packageId;

export function activePlanSlots(value: string, now = Date.now()) {
  const slots: Record<string, number> = JSON.parse(value);
  for (const [slot, expiry] of Object.entries(slots)) {
    if (expiry <= now) delete slots[slot];
  }
  return slots;
}

// Snapshot hanya mengikuti ID request. Heartbeat memperbarui waktu tanpa
// membatalkan konfirmasi, tetapi pergantian request wajib dikonfirmasi ulang.
export function planActivity(value: string) {
  const ids = Object.keys(activePlanSlots(value)).sort();
  return {
    count: ids.length,
    snapshot: createHash("sha256").update(JSON.stringify(ids)).digest("hex"),
  };
}

export async function planActivities(orders: { userId: string; packageId: string }[]) {
  const keys = [...new Set(orders.map(o => planLiveKey(o.userId, o.packageId)))];
  const rows = keys.length ? await prisma.setting.findMany({
    where: { key: { in: keys } }, select: { key: true, value: true },
  }) : [];
  return new Map(rows.map(row => [row.key, planActivity(row.value)]));
}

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
    const slots = activePlanSlots(row.value, now);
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

export async function acquirePlanSlot(
  apiKey: { id: string; userId: string },
  live: LiveRequestContext,
  client: AbortSignal,
  streaming: boolean,
) {
  const order = await prisma.order.findFirst({
    where: { userId: apiKey.userId, apiKeyId: apiKey.id, status: "APPROVED", productTypeSnapshot: UNLIMITED },
    select: { packageId: true },
  });
  if (!order) return null;
  const config = await prisma.setting.findUnique({ where: { key: planLimitKey(order.packageId) } });
  const limit = Number(config?.value);
  if (!validConcurrency(limit)) return null;
  const key = planLiveKey(apiKey.userId, order.packageId);
  const id = randomUUID();
  const result = await changeSlots(key, id, "take", limit);
  if (!result.ok) return { ...result, limit };

  const abort = new AbortController();
  let releasing: Promise<void> | undefined;
  function release(reason?: DOMException) {
    if (releasing) return releasing;
    clearInterval(heartbeat);
    clearTimeout(idle);
    client.removeEventListener("abort", disconnect);
    releasing = changeSlots(key, id, "release")
      .then(() => undefined)
      .catch(() => console.error("[plan] Gagal melepas slot"));
    abort.abort(reason);
    return releasing;
  }
  const disconnect = () => { void release(); };
  // Hanya kemajuan inferensi yang memperpanjang batas diam. Heartbeat DB
  // maupun komentar keep-alive SSE tidak boleh menghidupkan stream macet.
  const idle = setTimeout(() => {
    void release(new DOMException("Upstream tidak merespons", "TimeoutError"));
  }, streaming ? STREAM_IDLE_MS : NON_STREAM_TIMEOUT_MS);
  idle.unref();

  // Proses yang mati tidak meninggalkan slot permanen. Putus upstream bila
  // heartbeat gagal agar request tidak berjalan di luar batas.
  const heartbeat = setInterval(async () => {
    try {
      if (!(await changeSlots(key, id, "refresh")).ok) await release();
    } catch {
      await release();
    }
  }, LEASE_MS / 3);
  heartbeat.unref();
  client.addEventListener("abort", disconnect, { once: true });
  live.onDone(disconnect);
  if (client.aborted) disconnect();
  return {
    ok: true as const,
    signal: abort.signal,
    release,
    progress() {
      if (streaming && !releasing) idle.refresh();
    },
  };
}

export async function recordPlanTokens(id: string, total: number) {
  if (total <= 0) return;
  await prisma.apiKey.update({
    where: { id, billingMode: UNLIMITED },
    data: { tokenUsed: { increment: BigInt(total) } },
    select: { id: true },
  });
}
