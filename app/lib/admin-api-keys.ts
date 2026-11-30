import { prisma } from "./prisma";
import { toApiKeyView } from "./api-keys";
import type { ApiKeyView } from "./api-keys";
import { idrToToks } from "./constants";
import { archivedRequestTotals, archivedRequestTotalsByKey, num } from "./log-archive";

export type AdminApiKeyView = ApiKeyView & {
  userEmail: string;
  userId: string;
};

export async function listAllApiKeys(): Promise<AdminApiKeyView[]> {
  const keys = await prisma.apiKey.findMany({
    include: { user: { select: { email: true } } },
    orderBy: { createdAt: "desc" },
  });
  return keys.map((k) => ({
    ...toApiKeyView(k),
    userEmail: k.user.email,
    userId: k.userId,
  }));
}

/** Admin can disable/enable any key regardless of owner. */
export async function adminSetApiKeyEnabled(
  keyId: string,
  enabled: boolean,
): Promise<ApiKeyView | null> {
  const existing = await prisma.apiKey.findUnique({ where: { id: keyId } });
  if (!existing) return null;
  const updated = await prisma.apiKey.update({
    where: { id: keyId },
    data: { enabled },
  });
  return toApiKeyView(updated);
}

/** Admin can delete (revoke) any key — removes usage history too. */
export async function adminDeleteApiKey(keyId: string): Promise<boolean> {
  const existing = await prisma.apiKey.findUnique({ where: { id: keyId } });
  if (!existing) return false;
  await prisma.apiKey.delete({ where: { id: keyId } });
  return true;
}

export type AdminUserPackageStatus = "active" | "depleted" | "expired" | "disabled";

export type AdminUserPackageView = AdminApiKeyView & {
  status: AdminUserPackageStatus;
  usedPercent: number;
};

export type AdminUserPackagesSummary = {
  totalPackages: number;
  activePackages: number;
  depletedPackages: number;
  expiredPackages: number;
  totalRemainingTokens: number;
  totalUsedTokens: number;
};

/**
 * All TOKEN_PACKAGE API keys ever issued to users (i.e. purchased token
 * packages), enriched with owner email, computed status, and remaining
 * quota — plus aggregate totals for the admin overview cards.
 */
export async function listUserTokenPackages(): Promise<{
  packages: AdminUserPackageView[];
  summary: AdminUserPackagesSummary;
}> {
  const keys = await prisma.apiKey.findMany({
    where: { billingMode: "TOKEN_PACKAGE" },
    include: { user: { select: { email: true } } },
    orderBy: { createdAt: "desc" },
  });

  const packages: AdminUserPackageView[] = keys.map((k) => {
    const view = toApiKeyView(k);
    const status: AdminUserPackageStatus =
      !k.enabled || !k.isActive
        ? "disabled"
        : view.isExpired
          ? "expired"
          : view.tokenUsed >= view.tokenQuota
            ? "depleted"
            : "active";
    return {
      ...view,
      userEmail: k.user.email,
      userId: k.userId,
      status,
      usedPercent:
        view.tokenQuota > 0
          ? Math.min(100, (view.tokenUsed / view.tokenQuota) * 100)
          : 100,
    };
  });

  const active = packages.filter((p) => p.status === "active");
  const summary: AdminUserPackagesSummary = {
    totalPackages: packages.length,
    activePackages: active.length,
    depletedPackages: packages.filter((p) => p.status === "depleted").length,
    expiredPackages: packages.filter((p) => p.status === "expired").length,
    totalRemainingTokens: active.reduce(
      (sum, p) => sum + Math.max(0, p.tokenQuota - p.tokenUsed),
      0,
    ),
    totalUsedTokens: packages.reduce((sum, p) => sum + p.tokenUsed, 0),
  };

  return { packages, summary };
}

export type AdminKeyAnalytics = {
  totals: {
    totalKeys: number;
    activeKeys: number;
    disabledKeys: number;
    expiredKeys: number;
    totalRequests: number;
    totalInputTokens: number;
    totalOutputTokens: number;
    totalTokens: number;
    totalRevenue: number;
    failedRequests: number;
    avgResponseTime: number;
  };
  topUsers: {
    userId: string;
    email: string;
    requests: number;
    totalCost: number;
    totalTokens: number;
    keyCount: number;
  }[];
  revenueByKey: {
    keyId: string;
    keyName: string;
    userEmail: string;
    requests: number;
    totalCost: number;
    totalTokens: number;
  }[];
  tokenUsageByKey: {
    keyId: string;
    keyName: string;
    userEmail: string;
    inputTokens: number;
    outputTokens: number;
    totalTokens: number;
  }[];
  recentAbuse: {
    id: string;
    createdAt: string;
    userEmail: string;
    keyName: string;
    endpoint: string;
    model: string;
    statusCode: number;
    clientIp: string | null;
  }[];
};

export async function getAdminKeyAnalytics(): Promise<AdminKeyAnalytics> {
  const [
    totalKeys,
    activeKeys,
    disabledKeys,
    expiredKeys,
    agg,
    liveFailed,
    liveByUser,
    liveByKey,
    recentAbuseRaw,
    archived,
    archivedFailed,
    archivedByUser,
    archivedByKey,
  ] = await Promise.all([
    prisma.apiKey.count(),
    prisma.apiKey.count({ where: { isActive: true, enabled: true } }),
    prisma.apiKey.count({ where: { enabled: false } }),
    prisma.apiKey.count({
      where: { expiresAt: { lt: new Date() } },
    }),
    prisma.apiRequestLog.aggregate({
      _sum: { inputTokens: true, outputTokens: true, totalTokens: true, totalCost: true, responseTime: true },
      _count: true,
    }),
    prisma.apiRequestLog.count({ where: { success: false } }),
    prisma.apiRequestLog.groupBy({
      by: ["userId"],
      where: { userId: { not: null } },
      _sum: { totalCost: true, totalTokens: true },
      _count: true,
    }),
    prisma.apiRequestLog.groupBy({
      by: ["apiKeyId"],
      _sum: { inputTokens: true, outputTokens: true, totalTokens: true, totalCost: true },
      _count: true,
    }),
    prisma.apiRequestLog.findMany({
      where: { success: false },
      orderBy: { createdAt: "desc" },
      take: 20,
      include: {
        apiKey: {
          select: { name: true, label: true, user: { select: { email: true } } },
        },
      },
    }),
    // Ringkasan log lama yang sudah dihapus oleh job retensi.
    archivedRequestTotals(),
    archivedRequestTotals({ success: false }),
    prisma.apiRequestLogArchive.groupBy({
      by: ["userId"],
      where: { userId: { not: "" } },
      _sum: { totalCost: true, totalTokens: true, requests: true },
    }),
    archivedRequestTotalsByKey(),
  ]);

  // Gabungkan log detail + arsip, baru diurutkan dan diambil 10 teratas.
  const byUser = new Map<string, { requests: number; totalCost: number; totalTokens: number }>();
  for (const g of liveByUser) {
    if (!g.userId) continue;
    byUser.set(g.userId, {
      requests: g._count,
      totalCost: Number(g._sum.totalCost ?? 0),
      totalTokens: g._sum.totalTokens ?? 0,
    });
  }
  for (const g of archivedByUser) {
    const cur = byUser.get(g.userId) ?? { requests: 0, totalCost: 0, totalTokens: 0 };
    cur.requests += num(g._sum.requests);
    cur.totalCost += num(g._sum.totalCost);
    cur.totalTokens += num(g._sum.totalTokens);
    byUser.set(g.userId, cur);
  }
  const topUsersRaw = Array.from(byUser, ([userId, v]) => ({ userId, ...v }))
    .sort((a, b) => b.totalCost - a.totalCost)
    .slice(0, 10);

  const byKey = new Map<
    string,
    { requests: number; inputTokens: number; outputTokens: number; totalTokens: number; totalCost: number }
  >();
  for (const g of liveByKey) {
    byKey.set(g.apiKeyId, {
      requests: g._count,
      inputTokens: g._sum.inputTokens ?? 0,
      outputTokens: g._sum.outputTokens ?? 0,
      totalTokens: g._sum.totalTokens ?? 0,
      totalCost: Number(g._sum.totalCost ?? 0),
    });
  }
  for (const [apiKeyId, a] of archivedByKey) {
    const cur = byKey.get(apiKeyId) ?? { requests: 0, inputTokens: 0, outputTokens: 0, totalTokens: 0, totalCost: 0 };
    cur.requests += a.requests;
    cur.inputTokens += a.inputTokens;
    cur.outputTokens += a.outputTokens;
    cur.totalTokens += a.totalTokens;
    cur.totalCost += a.totalCost;
    byKey.set(apiKeyId, cur);
  }
  const keyRows = Array.from(byKey, ([apiKeyId, v]) => ({ apiKeyId, ...v }));
  const revenueByKeyRaw = [...keyRows].sort((a, b) => b.totalCost - a.totalCost).slice(0, 10);
  const tokenByKeyRaw = [...keyRows].sort((a, b) => b.totalTokens - a.totalTokens).slice(0, 10);

  // Resolve users for top users
  const userIds = topUsersRaw.map((u) => u.userId).filter((v): v is string => !!v);
  const users = userIds.length
    ? await prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, email: true } })
    : [];
  const emailById = new Map(users.map((u) => [u.id, u.email]));

  const topUsers: AdminKeyAnalytics["topUsers"] = [];
  for (const u of topUsersRaw) {
    if (!u.userId) continue;
    topUsers.push({
      userId: u.userId,
      email: emailById.get(u.userId) ?? "—",
      requests: u.requests,
      totalCost: u.totalCost,
      totalTokens: u.totalTokens,
      keyCount: await prisma.apiKey.count({ where: { userId: u.userId } }),
    });
  }

  // Resolve keys for revenue/token by key
  const keyIds = Array.from(
    new Set([...revenueByKeyRaw.map((r) => r.apiKeyId), ...tokenByKeyRaw.map((r) => r.apiKeyId)]),
  );
  const keys = keyIds.length
    ? await prisma.apiKey.findMany({
        where: { id: { in: keyIds } },
        select: { id: true, name: true, label: true, user: { select: { email: true } } },
      })
    : [];
  const keyInfoById = new Map(keys.map((k) => [k.id, k]));

  const revenueByKey: AdminKeyAnalytics["revenueByKey"] = revenueByKeyRaw.map((r) => {
    const info = keyInfoById.get(r.apiKeyId);
    return {
      keyId: r.apiKeyId,
      keyName: info?.name || info?.label || "—",
      userEmail: info?.user.email ?? "—",
      requests: r.requests,
      totalCost: r.totalCost,
      totalTokens: r.totalTokens,
    };
  });

  const tokenUsageByKey: AdminKeyAnalytics["tokenUsageByKey"] = tokenByKeyRaw.map((r) => {
    const info = keyInfoById.get(r.apiKeyId);
    return {
      keyId: r.apiKeyId,
      keyName: info?.name || info?.label || "—",
      userEmail: info?.user.email ?? "—",
      inputTokens: r.inputTokens,
      outputTokens: r.outputTokens,
      totalTokens: r.totalTokens,
    };
  });

  const recentAbuse: AdminKeyAnalytics["recentAbuse"] = recentAbuseRaw.map((l) => ({
    id: l.id,
    createdAt: l.createdAt.toISOString(),
    userEmail: l.apiKey?.user.email ?? "—",
    keyName: l.apiKey?.name || l.apiKey?.label || "—",
    endpoint: l.endpoint,
    model: l.model,
    statusCode: l.statusCode,
    clientIp: l.clientIp,
  }));

  const totalRequests = agg._count + archived.requests;
  const responseTimeSum = (agg._sum.responseTime ?? 0) + archived.responseTimeSum;
  return {
    totals: {
      totalKeys,
      activeKeys,
      disabledKeys,
      expiredKeys,
      totalRequests,
      totalInputTokens: (agg._sum.inputTokens ?? 0) + archived.inputTokens,
      totalOutputTokens: (agg._sum.outputTokens ?? 0) + archived.outputTokens,
      totalTokens: (agg._sum.totalTokens ?? 0) + archived.totalTokens,
      totalRevenue: Number(agg._sum.totalCost ?? 0) + archived.totalCost,
      failedRequests: liveFailed + archivedFailed.requests,
      avgResponseTime: totalRequests > 0 ? Math.round(responseTimeSum / totalRequests) : 0,
    },
    topUsers,
    revenueByKey,
    tokenUsageByKey,
    recentAbuse,
  };
}

// Re-export for convenience
export { idrToToks };
