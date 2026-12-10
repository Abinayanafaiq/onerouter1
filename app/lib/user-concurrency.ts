import { prisma } from "./prisma";
import type { LiveRequestContext } from "./live-metrics";

/**
 * Batas request yang boleh BERJALAN BERSAMAAN per user (gabungan semua API
 * key dan semua endpoint chat). Request ke-(N+1) langsung ditolak 429 sampai
 * salah satu request user itu selesai (termasuk stream yang masih berjalan).
 *
 * Nilai batas disimpan di tabel Setting (key: user_concurrency_limit) dan bisa
 * diubah admin kapan saja di /admin/settings. Kalau belum pernah diset,
 * dipakai DEFAULT_USER_CONCURRENCY_LIMIT. 0 = tanpa batas.
 * Tidak ada perubahan skema / migration.
 *
 * Penghitung slot disimpan in-memory per proses server (globalThis).
 */

const SETTING_KEY = "user_concurrency_limit";
export const DEFAULT_USER_CONCURRENCY_LIMIT = 3;
export const MAX_USER_CONCURRENCY_LIMIT = 1000;
const CACHE_TTL_MS = 15_000;

type ConcurrencyState = {
  active: Map<string, number>;
  cache: { limit: number; at: number } | null;
};

const globalForConcurrency = globalThis as unknown as { __userConcurrency?: ConcurrencyState };

function state(): ConcurrencyState {
  if (!globalForConcurrency.__userConcurrency) {
    globalForConcurrency.__userConcurrency = { active: new Map(), cache: null };
  }
  return globalForConcurrency.__userConcurrency;
}

function parseLimit(value: string | undefined | null): number {
  if (value === undefined || value === null || value.trim() === "") return DEFAULT_USER_CONCURRENCY_LIMIT;
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) return DEFAULT_USER_CONCURRENCY_LIMIT;
  return Math.min(Math.floor(n), MAX_USER_CONCURRENCY_LIMIT);
}

/** Batas konkuren per user saat ini (0 = tanpa batas). Di-cache 15 detik. */
export async function getUserConcurrencyLimit(): Promise<number> {
  const s = state();
  if (s.cache && Date.now() - s.cache.at < CACHE_TTL_MS) return s.cache.limit;
  try {
    const row = await prisma.setting.findUnique({ where: { key: SETTING_KEY } });
    const limit = parseLimit(row?.value);
    s.cache = { limit, at: Date.now() };
    return limit;
  } catch (e) {
    // DB bermasalah: pakai nilai lama kalau ada, jangan gagalkan request chat.
    console.error("[user-concurrency] gagal membaca setting:", e);
    return s.cache?.limit ?? DEFAULT_USER_CONCURRENCY_LIMIT;
  }
}

/** Simpan batas baru (dipanggil dari admin settings). Langsung berlaku. */
export async function setUserConcurrencyLimit(limit: number): Promise<number> {
  const value = String(Math.min(Math.max(0, Math.floor(limit)), MAX_USER_CONCURRENCY_LIMIT));
  await prisma.setting.upsert({
    where: { key: SETTING_KEY },
    update: { value },
    create: { key: SETTING_KEY, value },
  });
  const parsed = parseLimit(value);
  state().cache = { limit: parsed, at: Date.now() };
  return parsed;
}

/** Jumlah request user ini yang sedang berjalan di proses ini. */
export function getUserActiveRequests(userId: string): number {
  return state().active.get(userId) ?? 0;
}

/**
 * Ambil satu slot konkuren untuk user. Slot otomatis dilepas saat body respons
 * selesai terkirim / dibatalkan (lewat LiveRequestContext dari
 * trackLiveRequest). Mengembalikan { ok: false, limit } kalau sudah penuh.
 */
export async function acquireUserConcurrencySlot(
  userId: string,
  live: LiveRequestContext,
): Promise<{ ok: true } | { ok: false; limit: number; active: number }> {
  const limit = await getUserConcurrencyLimit();
  if (limit <= 0) return { ok: true };

  const { active } = state();
  const current = active.get(userId) ?? 0;
  if (current >= limit) {
    return { ok: false, limit, active: current };
  }
  active.set(userId, current + 1);

  let released = false;
  live.onDone(() => {
    if (released) return;
    released = true;
    const n = (active.get(userId) ?? 1) - 1;
    if (n <= 0) active.delete(userId);
    else active.set(userId, n);
  });
  return { ok: true };
}
