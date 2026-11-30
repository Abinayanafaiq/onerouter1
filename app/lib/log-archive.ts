import { prisma } from "./prisma";
import { Prisma } from "@prisma/client";

// Pembaca tabel *Archive (ringkasan harian log yang sudah dihapus oleh
// log-retention.ts). Total sepanjang masa = log detail + hasil fungsi di sini.

const DAY_MS = 86_400_000;
const WIB_OFFSET_MS = 7 * 3_600_000;

export function num(v: bigint | number | Prisma.Decimal | null | undefined): number {
  return Number(v ?? 0);
}

/** Tanggal WIB dari `d`, sebagai Date 00:00 UTC (format kolom @db.Date). */
function wibDate(d: Date): Date {
  return new Date(Math.floor((d.getTime() + WIB_OFFSET_MS) / DAY_MS) * DAY_MS);
}

/** Filter kolom `day` untuk rentang waktu opsional (presisi per hari WIB). */
export function archiveDayFilter(from?: Date | null, to?: Date | null): Prisma.DateTimeFilter | undefined {
  if (!from && !to) return undefined;
  const f: Prisma.DateTimeFilter = {};
  if (from) f.gte = wibDate(from);
  if (to) f.lte = wibDate(to);
  return f;
}

export type ArchivedTotals = {
  requests: number;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  totalCost: number;
};

export async function archivedUsageTotals(where: Prisma.UsageLogArchiveWhereInput = {}): Promise<ArchivedTotals> {
  const a = await prisma.usageLogArchive.aggregate({
    where,
    _sum: { requests: true, inputTokens: true, outputTokens: true, totalTokens: true, totalCost: true },
  });
  return {
    requests: num(a._sum.requests),
    inputTokens: num(a._sum.inputTokens),
    outputTokens: num(a._sum.outputTokens),
    totalTokens: num(a._sum.totalTokens),
    totalCost: num(a._sum.totalCost),
  };
}

export async function archivedRequestTotals(
  where: Prisma.ApiRequestLogArchiveWhereInput = {},
): Promise<ArchivedTotals & { responseTimeSum: number }> {
  const a = await prisma.apiRequestLogArchive.aggregate({
    where,
    _sum: {
      requests: true,
      inputTokens: true,
      outputTokens: true,
      totalTokens: true,
      totalCost: true,
      responseTimeSum: true,
    },
  });
  return {
    requests: num(a._sum.requests),
    inputTokens: num(a._sum.inputTokens),
    outputTokens: num(a._sum.outputTokens),
    totalTokens: num(a._sum.totalTokens),
    totalCost: num(a._sum.totalCost),
    responseTimeSum: num(a._sum.responseTimeSum),
  };
}

/** Total per key dari arsip ApiRequestLog, untuk digabung dengan groupBy log detail. */
export async function archivedRequestTotalsByKey(where: Prisma.ApiRequestLogArchiveWhereInput = {}) {
  const [all, ok] = await Promise.all([
    prisma.apiRequestLogArchive.groupBy({
      by: ["apiKeyId"],
      where,
      _sum: {
        requests: true,
        inputTokens: true,
        outputTokens: true,
        totalTokens: true,
        totalCost: true,
        responseTimeSum: true,
      },
    }),
    prisma.apiRequestLogArchive.groupBy({
      by: ["apiKeyId"],
      where: { ...where, success: true },
      _sum: { requests: true },
    }),
  ]);
  const okById = new Map(ok.map((g) => [g.apiKeyId, num(g._sum.requests)]));
  return new Map(
    all.map((g) => [
      g.apiKeyId,
      {
        requests: num(g._sum.requests),
        successCount: okById.get(g.apiKeyId) ?? 0,
        inputTokens: num(g._sum.inputTokens),
        outputTokens: num(g._sum.outputTokens),
        totalTokens: num(g._sum.totalTokens),
        totalCost: num(g._sum.totalCost),
        responseTimeSum: num(g._sum.responseTimeSum),
      },
    ]),
  );
}
