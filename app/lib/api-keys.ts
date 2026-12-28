import { prisma } from "./prisma";
import { generateApiKey, hashKey, maskFromParts, maskKey } from "./apikey";
import type { Prisma } from "@prisma/client";
import { archivedRequestTotals, archivedRequestTotalsByKey } from "./log-archive";
import { ownerPatchError } from "./api-key-policy";

/**
 * A safe, serializable representation of an API key for client/UI use.
 * Never contains the plaintext key or the hash.
 */
export type ApiKeyView = {
  id: string;
  name: string;
  maskedKey: string;
  prefix: string | null;
  last4: string | null;
  enabled: boolean;
  isActive: boolean;
  expiresAt: string | null;
  isExpired: boolean;
  lastUsedAt: string | null;
  ipWhitelist: string[];
  rateLimit: number | null;
  allowedModels: string[];
  requestCount: number;
  billingMode: string;
  tokenQuota: number;
  tokenUsed: number;
  remainingTokens: number;
  createdAt: string;
  updatedAt: string;
};

type ApiKeyRow = Prisma.ApiKeyGetPayload<Record<string, never>>;

function isExpired(expiresAt: Date | null): boolean {
  return expiresAt ? new Date(expiresAt) <= new Date() : false;
}

export function toApiKeyView(k: ApiKeyRow): ApiKeyView {
  // Prefer masking from stored prefix/last4 (no plaintext needed). Fall back to
  // masking the legacy plaintext key only if prefix/last4 are absent.
  const masked =
    k.prefix || k.last4
      ? maskFromParts(k.prefix, k.last4)
      : k.key
        ? maskKey(k.key)
        : "sk_live_" + "*".repeat(32);

  return {
    id: k.id,
    name: k.name || k.label || "API Key",
    maskedKey: masked,
    prefix: k.prefix,
    last4: k.last4,
    enabled: k.enabled,
    isActive: k.isActive,
    expiresAt: k.expiresAt ? k.expiresAt.toISOString() : null,
    isExpired: isExpired(k.expiresAt),
    lastUsedAt: k.lastUsedAt ? k.lastUsedAt.toISOString() : null,
    ipWhitelist: k.ipWhitelist ?? [],
    rateLimit: k.rateLimit ?? null,
    allowedModels: k.allowedModels ?? [],
    requestCount: k.requestCount,
    billingMode: k.billingMode,
    tokenQuota: Number(k.tokenQuota),
    tokenUsed: Number(k.tokenUsed),
    remainingTokens: Number(k.tokenQuota > k.tokenUsed ? k.tokenQuota - k.tokenUsed : 0n),
    createdAt: k.createdAt.toISOString(),
    updatedAt: k.updatedAt.toISOString(),
  };
}

export async function listApiKeys(userId: string): Promise<ApiKeyView[]> {
  const keys = await prisma.apiKey.findMany({
    where: { userId, deletedAt: null, billingMode: { not: "UNLIMITED" } },
    orderBy: { createdAt: "desc" },
  });
  return keys.map(toApiKeyView);
}

export type CreateApiKeyInput = {
  userId: string;
  name: string;
  expiresAt?: Date | null;
  ipWhitelist?: string[];
  rateLimit?: number | null;
  allowedModels?: string[];
};

export type CreateApiKeyResult = {
  view: ApiKeyView;
  /** Full plaintext key — returned exactly once, at creation time. */
  plaintext: string;
};

export async function createApiKey(input: CreateApiKeyInput): Promise<CreateApiKeyResult> {
  const generated = generateApiKey();
  const created = await prisma.apiKey.create({
    data: {
      userId: input.userId,
      key: null,
      keyHash: generated.keyHash,
      prefix: generated.prefix,
      last4: generated.last4,
      name: input.name,
      label: input.name,
      masterApiKey: null,
      enabled: true,
      isActive: true,
      ipWhitelist: input.ipWhitelist ?? [],
      rateLimit: input.rateLimit ?? null,
      allowedModels: input.allowedModels ?? [],
      expiresAt: input.expiresAt ?? null,
      lastResetDay: new Date(),
    },
  });
  return { view: toApiKeyView(created), plaintext: generated.key };
}

/** Verify a key belongs to the user (and is not deleted) before mutating it. */
async function ownedKey(userId: string, keyId: string): Promise<ApiKeyRow | null> {
  const key = await prisma.apiKey.findFirst({ where: { id: keyId, userId, deletedAt: null } });
  return key;
}

export type UpdateApiKeyInput = {
  name?: string;
  enabled?: boolean;
  expiresAt?: Date | null;
  ipWhitelist?: string[];
  rateLimit?: number | null;
  allowedModels?: string[];
};

export type UpdateApiKeyResult = { key: ApiKeyView } | { error: string } | null;

export async function updateApiKey(
  userId: string,
  keyId: string,
  patch: UpdateApiKeyInput,
): Promise<UpdateApiKeyResult> {
  const existing = await ownedKey(userId, keyId);
  if (!existing || existing.billingMode === "UNLIMITED") return null;
  const error = ownerPatchError(existing, patch);
  if (error) {
    console.warn(`[updateApiKey] ditolak user=${userId} key=${keyId} mode=${existing.billingMode} field=${Object.keys(patch).join(",")}`);
    return { error };
  }

  const data: Prisma.ApiKeyUpdateInput = {};
  if (patch.name !== undefined) {
    data.name = patch.name;
    data.label = patch.name;
  }
  if (patch.enabled !== undefined) data.enabled = patch.enabled;
  if (patch.expiresAt !== undefined) data.expiresAt = patch.expiresAt;
  if (patch.ipWhitelist !== undefined) data.ipWhitelist = patch.ipWhitelist;
  if (patch.rateLimit !== undefined) data.rateLimit = patch.rateLimit;
  if (patch.allowedModels !== undefined) data.allowedModels = patch.allowedModels;

  const updated = await prisma.apiKey.update({ where: { id: keyId }, data });
  return { key: toApiKeyView(updated) };
}

/**
 * Regenerate: rotate the secret in place. The key id (and its usage history)
 * is preserved; the old secret is invalidated immediately. Returns the new
 * plaintext once.
 */
export async function regenerateApiKey(
  userId: string,
  keyId: string,
): Promise<CreateApiKeyResult | null> {
  const existing = await ownedKey(userId, keyId);
  // Key yang dikunci admin (isActive=false) tidak boleh hidup lagi lewat rotasi.
  if (!existing || !existing.isActive) return null;

  const generated = generateApiKey();
  const updated = await prisma.apiKey.update({
    where: { id: keyId },
    data: {
      // Paid package keys (TOKEN_PACKAGE & LEGACY) are short-lived purchased
      // products whose owners must be able to view/copy them anytime — keep
      // the plaintext, exactly like order-issued package keys. PAYG keys
      // stay hash-only.
      key: existing.billingMode !== "PAYG" ? generated.key : null,
      keyHash: generated.keyHash,
      prefix: generated.prefix,
      last4: generated.last4,
    },
  });
  return { view: toApiKeyView(updated), plaintext: generated.key };
}

/** Lightweight guard lookup for ownership-scoped route guards. */
export async function getOwnedKeyGuard(
  userId: string,
  keyId: string,
): Promise<{ billingMode: string; expiresAt: Date | null; isActive: boolean } | null> {
  const key = await prisma.apiKey.findFirst({
    where: { id: keyId, userId, deletedAt: null },
    select: { billingMode: true, expiresAt: true, isActive: true },
  });
  return key ?? null;
}

export async function setApiKeyEnabled(
  userId: string,
  keyId: string,
  enabled: boolean,
): Promise<UpdateApiKeyResult> {
  return updateApiKey(userId, keyId, { enabled });
}

/**
 * A paid package key (TOKEN_PACKAGE & LEGACY) still holds value while it is
 * not expired and has quota left. The user's own `enabled` toggle does not
 * matter here — a disabled key can be re-enabled, so its quota is still real.
 */
export function packageKeyHasValue(
  k: { expiresAt: Date | null; tokenUsed: bigint; tokenQuota: bigint },
  now: Date = new Date(),
): boolean {
  return (k.expiresAt === null || k.expiresAt > now) && k.tokenUsed < k.tokenQuota;
}

export type DeleteApiKeyResult = "deleted" | "not_found" | "package_active";

/**
 * PAYG keys are hard-deleted. Paid package keys (TOKEN_PACKAGE & LEGACY) are
 * soft-deleted instead: the key is switched off and hidden from the user, but
 * the row stays so order history, usage logs and admin records remain intact.
 *
 * A package key that still holds value (not expired, quota left) is refused:
 * deleting it would silently forfeit paid quota that the user cannot restore
 * via the API. The user can disable or regenerate the key instead.
 */
export async function deleteApiKey(userId: string, keyId: string): Promise<DeleteApiKeyResult> {
  const existing = await ownedKey(userId, keyId);
  if (!existing) return "not_found";
  if (existing.billingMode === "PAYG") {
    await prisma.apiKey.delete({ where: { id: keyId } });
    return "deleted";
  }
  if (existing.billingMode === "UNLIMITED" && (!existing.expiresAt || existing.expiresAt > new Date())) return "package_active";
  if (packageKeyHasValue(existing)) return "package_active";
  // Re-check the guard in the write itself so a concurrent quota top-up or
  // renewal between the read and the update cannot slip through.
  const result = await prisma.apiKey.updateMany({
    where: {
      id: keyId,
      userId,
      deletedAt: null,
      OR: [
        { expiresAt: { lte: new Date() } },
        { billingMode: { not: "UNLIMITED" }, tokenUsed: { gte: prisma.apiKey.fields.tokenQuota } },
      ],
    },
    data: softDeleteData(),
  });
  return result.count > 0 ? "deleted" : "package_active";
}

function softDeleteData() {
  return { deletedAt: new Date(), enabled: false, isActive: false };
}

/**
 * Soft-delete every package key of the user that can no longer be used:
 * expired or quota exhausted. Packages that still hold value (including ones
 * the user merely disabled) are never touched.
 * Returns the number of keys removed.
 */
export async function deleteInactivePackageKeys(userId: string): Promise<number> {
  const now = new Date();
  const keys = await prisma.apiKey.findMany({
    where: { userId, billingMode: "TOKEN_PACKAGE", deletedAt: null },
    select: { id: true, expiresAt: true, tokenUsed: true, tokenQuota: true },
  });
  const ids = keys.filter((k) => !packageKeyHasValue(k, now)).map((k) => k.id);
  if (ids.length === 0) return 0;
  const result = await prisma.apiKey.updateMany({
    where: { id: { in: ids }, userId, deletedAt: null },
    data: softDeleteData(),
  });
  return result.count;
}

/** Per-key usage statistics for the dashboard. */
export type ApiKeyStats = {
  keyId: string;
  totalRequests: number;
  totalInputTokens: number;
  totalOutputTokens: number;
  totalTokens: number;
  totalCost: number;
  successCount: number;
  failedCount: number;
  successRate: number;
  avgResponseTime: number;
  lastUsedAt: string | null;
};

export async function getApiKeyStats(userId: string, keyId: string): Promise<ApiKeyStats | null> {
  const key = await ownedKey(userId, keyId);
  if (!key) return null;

  // Log detail + ringkasan log lama yang sudah dihapus oleh job retensi.
  const [agg, liveSuccess, archived, archivedSuccess] = await Promise.all([
    prisma.apiRequestLog.aggregate({
      where: { apiKeyId: keyId },
      _sum: { inputTokens: true, outputTokens: true, totalTokens: true, totalCost: true, responseTime: true },
      _count: true,
    }),
    prisma.apiRequestLog.count({ where: { apiKeyId: keyId, success: true } }),
    archivedRequestTotals({ apiKeyId: keyId }),
    archivedRequestTotals({ apiKeyId: keyId, success: true }),
  ]);

  const totalRequests = agg._count + archived.requests;
  const successCount = liveSuccess + archivedSuccess.requests;
  const responseTimeSum = (agg._sum.responseTime ?? 0) + archived.responseTimeSum;
  return {
    keyId,
    totalRequests,
    totalInputTokens: (agg._sum.inputTokens ?? 0) + archived.inputTokens,
    totalOutputTokens: (agg._sum.outputTokens ?? 0) + archived.outputTokens,
    totalTokens: (agg._sum.totalTokens ?? 0) + archived.totalTokens,
    totalCost: Number(agg._sum.totalCost ?? 0) + archived.totalCost,
    successCount,
    failedCount: totalRequests - successCount,
    successRate: totalRequests > 0 ? (successCount / totalRequests) * 100 : 0,
    avgResponseTime: totalRequests > 0 ? Math.round(responseTimeSum / totalRequests) : 0,
    lastUsedAt: key.lastUsedAt ? key.lastUsedAt.toISOString() : null,
  };
}

/** Stats for every key belonging to a user, plus the current wallet balance. */
export async function getAllApiKeyStats(
  userId: string,
): Promise<{ stats: Record<string, ApiKeyStats>; remainingBalance: number }> {
  const [keys, wallet] = await Promise.all([
    prisma.apiKey.findMany({ where: { userId }, select: { id: true, lastUsedAt: true } }),
    prisma.wallet.findUnique({ where: { userId } }),
  ]);

  const keyIds = keys.map((k) => k.id);
  const lastUsedById = new Map(keys.map((k) => [k.id, k.lastUsedAt]));

  if (keyIds.length === 0) {
    return { stats: {}, remainingBalance: Number(wallet?.balance ?? 0) };
  }

  const [grouped, successGrouped, archivedById] = await Promise.all([
    prisma.apiRequestLog.groupBy({
      by: ["apiKeyId"],
      where: { apiKeyId: { in: keyIds } },
      _sum: { inputTokens: true, outputTokens: true, totalTokens: true, totalCost: true, responseTime: true },
      _count: true,
    }),
    prisma.apiRequestLog.groupBy({
      by: ["apiKeyId"],
      where: { apiKeyId: { in: keyIds }, success: true },
      _count: true,
    }),
    archivedRequestTotalsByKey({ apiKeyId: { in: keyIds } }),
  ]);

  const successById = new Map(successGrouped.map((g) => [g.apiKeyId, g._count]));
  const liveById = new Map(grouped.map((g) => [g.apiKeyId, g]));

  const stats: Record<string, ApiKeyStats> = {};
  for (const id of keyIds) {
    stats[id] = {
      keyId: id,
      totalRequests: 0,
      totalInputTokens: 0,
      totalOutputTokens: 0,
      totalTokens: 0,
      totalCost: 0,
      successCount: 0,
      failedCount: 0,
      successRate: 0,
      avgResponseTime: 0,
      lastUsedAt: lastUsedById.get(id)?.toISOString() ?? null,
    };
  }

  for (const id of keyIds) {
    const g = liveById.get(id);
    const a = archivedById.get(id);
    if (!g && !a) continue;
    const total = (g?._count ?? 0) + (a?.requests ?? 0);
    const success = (successById.get(id) ?? 0) + (a?.successCount ?? 0);
    const responseTimeSum = (g?._sum.responseTime ?? 0) + (a?.responseTimeSum ?? 0);
    stats[id] = {
      keyId: id,
      totalRequests: total,
      totalInputTokens: (g?._sum.inputTokens ?? 0) + (a?.inputTokens ?? 0),
      totalOutputTokens: (g?._sum.outputTokens ?? 0) + (a?.outputTokens ?? 0),
      totalTokens: (g?._sum.totalTokens ?? 0) + (a?.totalTokens ?? 0),
      totalCost: Number(g?._sum.totalCost ?? 0) + (a?.totalCost ?? 0),
      successCount: success,
      failedCount: total - success,
      successRate: total > 0 ? (success / total) * 100 : 0,
      avgResponseTime: total > 0 ? Math.round(responseTimeSum / total) : 0,
      lastUsedAt: lastUsedById.get(id)?.toISOString() ?? null,
    };
  }

  return { stats, remainingBalance: Number(wallet?.balance ?? 0) };
}
