import { prisma } from "@/app/lib/prisma";
import { computeSessionHash } from "@/app/lib/proxy-utils";

/**
 * `safety_identifier` per model — dikirim ke upstream hanya untuk model yang
 * diaktifkan admin (mis. model uncensored di mitra yang memakai reseller
 * attribution). Mitra lain banyak yang menolak field tambahan, jadi defaultnya
 * MATI untuk semua model.
 *
 * Disimpan sebagai JSON array model ID publik di tabel Setting
 * (key: safety_identifier_models). Tidak ada perubahan skema / migration.
 *
 * Nilai identifier = computeSessionHash(userId): HMAC-SHA256 hex (64 karakter)
 * dari user ID, stabil per pelanggan dan tidak bisa dibalik ke user ID tanpa
 * SESSION_HASH_SECRET. Untuk melacak pelanggan dari hash yang dilaporkan mitra,
 * hitung ulang computeSessionHash(userId) — jangan ganti secret-nya, karena
 * semua identifier akan berubah.
 */

const SETTING_KEY = "safety_identifier_models";
const CACHE_TTL_MS = 30_000;

let cache: { models: Set<string>; at: number } | null = null;

function parseSetting(value: string | undefined): Set<string> {
  if (!value) return new Set();
  try {
    const arr = JSON.parse(value);
    if (!Array.isArray(arr)) return new Set();
    return new Set(arr.filter((v): v is string => typeof v === "string" && v.trim().length > 0).map((v) => v.trim()));
  } catch {
    return new Set();
  }
}

/** Daftar model ID publik yang mengirim safety_identifier. Di-cache 30 detik. */
export async function getSafetyIdentifierModels(): Promise<Set<string>> {
  if (cache && Date.now() - cache.at < CACHE_TTL_MS) return cache.models;
  try {
    const row = await prisma.setting.findUnique({ where: { key: SETTING_KEY } });
    cache = { models: parseSetting(row?.value), at: Date.now() };
    return cache.models;
  } catch (e) {
    // DB bermasalah: pakai cache lama kalau ada, jangan gagalkan request chat.
    console.error("[safety-identifier] gagal membaca setting:", e);
    return cache?.models ?? new Set();
  }
}

/** Aktifkan / matikan safety_identifier untuk satu model ID publik. */
export async function setSafetyIdentifierForModel(modelId: string, enabled: boolean): Promise<Set<string>> {
  const id = modelId.trim();
  const row = await prisma.setting.findUnique({ where: { key: SETTING_KEY } });
  const models = parseSetting(row?.value);
  if (enabled) models.add(id);
  else models.delete(id);
  const value = JSON.stringify([...models].sort());
  await prisma.setting.upsert({
    where: { key: SETTING_KEY },
    update: { value },
    create: { key: SETTING_KEY, value },
  });
  cache = { models, at: Date.now() };
  return models;
}

/**
 * Pasang atau buang safety_identifier di body request, in place. Panggil
 * SETELAH stripUnsupportedFields (field ini tidak ada di allowlist).
 *
 * - Model aktif: safety_identifier = hash user kita. `user` dari client dibuang
 *   supaya client tidak bisa mengganti-ganti identitas (upstream memakai
 *   `user` sebagai fallback identifier).
 * - Model tidak aktif: safety_identifier dari client dibuang; body lain tidak
 *   disentuh.
 *
 * `modelIds` = semua ID yang mewakili model ini (publik, upstream/master);
 * cukup salah satunya terdaftar.
 */
export async function applySafetyIdentifier(
  body: Record<string, unknown>,
  userId: string,
  modelIds: Array<string | null | undefined>,
): Promise<boolean> {
  const enabledModels = await getSafetyIdentifierModels();
  const enabled = modelIds.some((id) => !!id && enabledModels.has(id));
  if (!enabled) {
    delete body.safety_identifier;
    return false;
  }
  body.safety_identifier = computeSessionHash(userId);
  delete body.user;
  return true;
}
