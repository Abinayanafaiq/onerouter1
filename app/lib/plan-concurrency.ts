import { createHash, randomUUID } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import type { LiveRequestContext } from "./live-metrics";
import { planLimits } from "./plan-settings";
import { planLimitKey, validConcurrency, UNLIMITED } from "./unlimited";

const LEASE_MS = 120_000;
const STREAM_IDLE_MS = 120_000;
const NON_STREAM_TIMEOUT_MS = 300_000;

export const planLiveKey = (userId: string, packageId: string) => "plan:live:" + userId + ":" + packageId;

export const passLiveKey = (apiKeyId: string) => "pass:live:" + apiKeyId;

const PASS_CACHE_MS = 15_000;
const PASS_CACHE_MAX = 5_000;
const passCache = new Map<string, { packageId: string | null; limit: number | null; at: number }>();

/**
 * Batas request bersamaan Token Pass untuk kunci ini, atau null jika kuncinya
 * berasal dari paket token biasa. Dipanggil di setiap request paket, jadi
 * disimpan 15 detik. Asal paket sebuah kunci tidak pernah berubah.
 */
export async function passLimit(apiKey: { id: string; userId: string }) {
  const cached = passCache.get(apiKey.id);
  if (cached && Date.now() - cached.at < PASS_CACHE_MS) return cached.limit;
  try {
    const packageId = cached ? cached.packageId : (await prisma.order.findFirst({
      where: { userId: apiKey.userId, apiKeyId: apiKey.id, status: "APPROVED" },
      select: { packageId: true },
    }))?.packageId ?? null;
    const limit = packageId ? (await planLimits([packageId])).get(packageId) ?? null : null;
    if (passCache.size >= PASS_CACHE_MAX) passCache.clear();
    passCache.set(apiKey.id, { packageId, limit, at: Date.now() });
    return limit;
  } catch (e) {
    // Gangguan DB tidak boleh mematikan paket biasa. Tanpa nilai lama,
    // pemanggil memakai batas umum per akun.
    console.error("[token-pass] gagal membaca batas:", e instanceof Error ? e.message : e);
    return cached?.limit ?? null;
  }
}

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

export function planActivities(orders: { userId: string; packageId: string }[]) {
  return slotActivities([...new Set(orders.map(o => planLiveKey(o.userId, o.packageId)))]);
}

/** Request aktif per kunci planLiveKey atau passLiveKey. */
export async function slotActivities(keys: string[]) {
  const rows = keys.length ? await prisma.setting.findMany({
    where: { key: { in: keys } }, select: { key: true, value: true },
  }) : [];
  return new Map(rows.map(row => [row.key, planActivity(row.value)]));
}

/**
 * Bebaskan semua slot jika request aktifnya masih sama dengan yang dilihat admin.
 * Mengembalikan jumlah request, atau null jika sudah berubah.
 */
export async function resetSlots(
  tx: Prisma.TransactionClient, key: string, snapshot: string,
  audit: { actorUserId: string; action: string; target: string },
) {
  // Kunci baris yang sama dengan take/refresh/release sampai audit tersimpan.
  const [row] = await tx.$queryRaw<{ value: string }[]>`
    SELECT "value" FROM "Setting" WHERE "key" = ${key} FOR UPDATE
  `;
  const activity = row && planActivity(row.value);
  if (!activity?.count || activity.snapshot !== snapshot) return null;
  await tx.setting.delete({ where: { key } });
  await tx.auditLog.create({ data: { ...audit, target: audit.target + " (" + activity.count + " request)" } });
  return activity.count;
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
  return holdSlot(planLiveKey(apiKey.userId, order.packageId), limit, live, client, streaming);
}

/** Setiap pembelian Token Pass punya slot sendiri, terpisah dari batas umum per akun. */
export function acquirePassSlot(
  apiKeyId: string, limit: number, live: LiveRequestContext, client: AbortSignal, streaming: boolean,
) {
  return holdSlot(passLiveKey(apiKeyId), limit, live, client, streaming);
}

async function holdSlot(
  key: string, limit: number, live: LiveRequestContext, client: AbortSignal, streaming: boolean,
) {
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
