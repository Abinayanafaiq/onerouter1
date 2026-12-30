import { agenticPackages, planLimits, planError } from "./plan-settings";
import { planSlots } from "./plan-stock";
import { prisma } from "./prisma";
import type { Package } from "@prisma/client";

export type PackageDef = Package & { features: string[]; highlight?: boolean; concurrency?: number; agentic?: boolean };

/**
 * Set true untuk mengaktifkan kembali pembayaran crypto (BTCPay & USDT BEP20)
 * pada checkout paket. Tidak mempengaruhi top-up PAYG di wallet.
 */
export const PACKAGE_CRYPTO_ENABLED = false;

/**
 * Feature lines that CANNOT be derived from package columns. The token quota
 * and active-duration lines are generated from the actual DB values in
 * enrich() — never hardcoded — so the pricing page can never drift out of
 * sync when an admin edits a package's quota or duration.
 */
const EXTRA_FEATURES: Record<string, string[]> = {
  "token-20m-1d": ["Semua model aktif kecuali kimi-k3", "Input + output dihitung"],
  "token-40m-1d": ["Semua model aktif kecuali kimi-k3", "Input + output dihitung"],
  "token-50m-1d": ["Semua model aktif kecuali kimi-k3", "Input + output dihitung"],
  mini: [
    "Semua model AI tersedia",
    "Limit request 20/menit",
  ],
  mid: [
    "Semua model AI tersedia",
    "Limit request 60/menit",
    "Priority support",
  ],
  pro: [
    "Semua model AI tersedia",
    "Tanpa limit request",
    "Priority support",
    "Akses model premium maks",
  ],
};

const HIGHLIGHTS = new Set(["token-40m-1d"]);

/** "10 Juta Token" — derived from the DB quota, never a stale hardcoded number. */
export function formatTokenQuota(tokenQuota: bigint): string {
  const quota = Number(tokenQuota);
  if (quota >= 1_000_000) {
    const millions = quota / 1_000_000;
    return `${millions.toLocaleString("id-ID", { maximumFractionDigits: 1 })} Juta Token`;
  }
  return `${quota.toLocaleString("id-ID")} Token`;
}

/** "Aktif 24 jam" for 1-day packages, otherwise "Aktif N hari". */
export function formatDuration(durationDays: number): string {
  return durationDays === 1 ? "Aktif 24 jam" : `Aktif ${durationDays} hari`;
}

function enrich(p: Package, concurrency?: number, agentic = false): PackageDef {
  const allowed = p.allowedModels ?? [];
  const extras = EXTRA_FEATURES[p.id] ?? [];
  return {
    ...p,
    concurrency,
    agentic,
    features: [
      formatTokenQuota(p.tokenQuota),
      formatDuration(p.durationDays),
      // Derived from the DB restriction, so buyers always know up-front
      // whether the package covers all models or only specific ones.
      // Legacy entries with hand-written EXTRA_FEATURES already carry a
      // "Semua model aktif" line — don't duplicate it.
      ...(allowed.length > 0
        ? [`Khusus model ${allowed.join(", ")}`]
        : extras.length > 0
          ? []
          : ["Semua model paket aktif"]),
      ...(concurrency ? [`Token Pass: maksimal ${concurrency} request bersamaan`] : []),
      ...(agentic ? ["Khusus agentic coding"] : []),
      ...extras,
    ],
    highlight: HIGHLIGHTS.has(p.id),
  };
}

export async function getAllPackages(): Promise<PackageDef[]> {
  const packages = await prisma.package.findMany({
    where: { isActive: true, productType: "TOKEN_PACKAGE" },
    orderBy: { sort: "asc" },
  });
  // Hanya paket yang punya batas sendiri (Token Pass) yang muncul di sini.
  const ids = packages.map(p => p.id);
  const [limits, agentic] = await Promise.all([planLimits(ids), agenticPackages(ids)]);
  return packages.map(p => enrich(p, limits.get(p.id), agentic.has(p.id)));
}

export async function findPackage(id: string): Promise<PackageDef | null> {
  const p = await prisma.package.findUnique({ where: { id } });
  if (!p || !p.isActive) return null;
  if (p.productType === "UNLIMITED") {
    const [limits, slots] = await Promise.all([planLimits([p.id]), planSlots(prisma, [p.id])]);
    const concurrency = limits.get(p.id);
    if (await planError(concurrency, p.allowedModels, p.price, p.durationDays)) return null;
    return { ...p, stock: slots.get(p.id)?.available ?? 0, concurrency, features: ["Tanpa kuota token", formatDuration(p.durationDays)] };
  }
  const [limits, agentic] = await Promise.all([planLimits([p.id]), agenticPackages([p.id])]);
  return enrich(p, p.productType === "TOKEN_PACKAGE" ? limits.get(p.id) : undefined, agentic.has(p.id));
}
