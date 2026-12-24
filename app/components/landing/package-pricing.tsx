"use client";

import { useState } from "react";
import { Link } from "@/i18n/navigation";
import { PackageBrandIcon } from "@/app/components/package-brand-icon";
import { modelDisplayName } from "@/app/lib/model-display-name";

export type LandingPackage = {
  id: string;
  name: string;
  price: number;
  toksPrice: number | null;
  /** Kuota token dalam angka biasa (sudah dikonversi dari BigInt di server). */
  tokenQuota: number;
  durationDays: number;
  stock: number;
  isPromo: boolean;
  highlight: boolean;
  isSpecial: boolean;
  group: string;
  features: string[];
};

export type LandingPackageGroup = { key: string; title: string };

/** Grup yang punya logo brand; grup lain (general/other) tampil tanpa ikon. */
const BRANDED_GROUPS = new Set(["glm", "kimi", "deepseek", "gemini", "qwen", "minimax", "claude"]);

function formatQuota(quota: number, isEn: boolean): string {
  if (quota >= 1_000_000) {
    const value = (quota / 1_000_000).toLocaleString(isEn ? "en-US" : "id-ID", { maximumFractionDigits: 1 });
    return `${value} ${isEn ? "million tokens" : "juta token"}`;
  }
  return `${quota.toLocaleString(isEn ? "en-US" : "id-ID")} ${isEn ? "tokens" : "token"}`;
}

function formatDuration(days: number, isEn: boolean): string {
  if (isEn) return days === 1 ? "24 hours" : `${days} days`;
  return days === 1 ? "24 jam" : `${days} hari`;
}

function BrandIcon({ group, onDark }: { group: string; onDark: boolean }) {
  if (!BRANDED_GROUPS.has(group)) return null;
  return <PackageBrandIcon group={group} className={`size-5 shrink-0 brightness-0 ${onDark ? "invert" : ""}`} />;
}

/** Nama paket yang masih berupa model ID dirapikan; nama lain dipakai apa adanya. */
const packageTitle = (name: string) =>
  /\s/.test(name.trim()) ? name : modelDisplayName({ name, modelId: name });

export function PackagePricing({
  packages,
  groups,
  isEn,
}: {
  packages: LandingPackage[];
  groups: LandingPackageGroup[];
  isEn: boolean;
}) {
  const [selected, setSelected] = useState<string>("all");
  const [showSoldOut, setShowSoldOut] = useState(false);
  const visible = selected === "all" ? packages : packages.filter((p) => p.group === selected);
  // Paket yang stoknya habis dilipat dulu supaya daftar tidak dipenuhi kartu "Stok habis".
  const available = visible.filter((p) => p.stock > 0);
  const soldOutCount = visible.length - available.length;
  const canCollapse = available.length > 0 && soldOutCount > 0;
  const shown = canCollapse && !showSoldOut ? available : visible;
  const nf = (n: number) => n.toLocaleString(isEn ? "en-US" : "id-ID");

  if (packages.length === 0) {
    return (
      <div className="rounded-3xl bg-white px-5 py-14 text-center text-muted-foreground">
        {isEn ? "Packages are being updated. Please check back soon." : "Paket sedang diperbarui. Silakan cek kembali sebentar lagi."}
      </div>
    );
  }

  return (
    <div>
      {groups.length > 1 && (
        <div className="mb-6 flex flex-wrap gap-2" role="group" aria-label={isEn ? "Filter packages" : "Filter paket"}>
          {[{ key: "all", title: isEn ? "All packages" : "Semua paket" }, ...groups].map((g) => (
            <button key={g.key} type="button" aria-pressed={selected === g.key} onClick={() => setSelected(g.key)}
              className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-white px-4 text-[15px] font-medium hover:bg-[#f3f8ff] aria-pressed:bg-[#0a1845] aria-pressed:text-white">
              <BrandIcon group={g.key} onDark={selected === g.key} />
              {g.title}
            </button>
          ))}
        </div>
      )}

      <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
        {shown.map((pkg) => {
          const soldOut = pkg.stock <= 0;
          const lowStock = !soldOut && pkg.stock <= 5;
          const perMillion = pkg.tokenQuota > 0 ? Math.round(pkg.price / (pkg.tokenQuota / 1_000_000)) : null;
          const badge = pkg.isPromo ? "Promo" : pkg.highlight ? (isEn ? "Recommended" : "Rekomendasi") : null;
          return (
            <article key={pkg.id} className={`flex min-w-0 flex-col rounded-3xl bg-white p-6 ${pkg.highlight ? "ring-2 ring-accent" : ""} ${soldOut ? "opacity-60" : ""}`}>
              <div className="flex items-start gap-2.5">
                <BrandIcon group={pkg.group} onDark={false} />
                <h3 className="min-w-0 flex-1 text-[17px] leading-tight font-semibold tracking-[-0.025em] [overflow-wrap:anywhere]">{packageTitle(pkg.name)}</h3>
                {badge && <span className="shrink-0 rounded-lg bg-accent px-2 py-1 text-xs font-semibold text-white">{badge}</span>}
              </div>
              <p className="mt-6 text-[30px] leading-none font-semibold tracking-[-0.05em]">{formatQuota(pkg.tokenQuota, isEn)}</p>
              <p className="mt-2 text-[15px] text-muted-foreground">
                {formatDuration(pkg.durationDays, isEn)}
                {perMillion !== null && <> · Rp{nf(perMillion)} {isEn ? "per 1 million" : "per 1 juta"}</>}
              </p>
              {pkg.features.length > 2 && (
                <ul className="mt-4 space-y-1.5 text-sm leading-relaxed text-muted-foreground">
                  {pkg.features.slice(2, 5).map((f) => <li key={f} className="[overflow-wrap:anywhere]">{f}</li>)}
                </ul>
              )}
              <div className="mt-auto flex flex-wrap items-end justify-between gap-3 pt-6">
                <div>
                  <p className="text-[26px] leading-none font-semibold tracking-[-0.045em]">Rp{nf(pkg.price)}</p>
                  <p className="mt-1.5 text-sm text-muted-foreground">
                    {lowStock ? (isEn ? `${nf(pkg.stock)} left` : `Sisa ${nf(pkg.stock)}`)
                      : pkg.toksPrice ? `${isEn ? "or" : "atau"} ${nf(pkg.toksPrice)} TOKS`
                      : isEn ? "One-time payment" : "Sekali bayar"}
                  </p>
                </div>
                {soldOut ? (
                  <span className="inline-flex min-h-12 items-center text-[15px] font-medium text-muted-foreground">{isEn ? "Sold out" : "Stok habis"}</span>
                ) : (
                  <Link href={`/checkout/${pkg.id}`} aria-label={`${isEn ? "Buy" : "Beli"} ${packageTitle(pkg.name)}, ${formatQuota(pkg.tokenQuota, isEn)}`}
                    className="inline-flex min-h-12 items-center rounded-xl bg-[#0a1845] px-5 text-[15px] font-semibold text-white transition-colors hover:bg-accent">
                    {isEn ? "Buy package" : "Beli paket"}
                  </Link>
                )}
              </div>
            </article>
          );
        })}
      </div>

      {canCollapse && (
        <button type="button" onClick={() => setShowSoldOut((v) => !v)} aria-expanded={showSoldOut}
          className="mt-5 min-h-11 text-[15px] font-medium underline underline-offset-4">
          {showSoldOut
            ? isEn ? "Hide sold-out packages" : "Sembunyikan paket yang habis"
            : isEn ? `Show ${nf(soldOutCount)} sold-out packages` : `Lihat ${nf(soldOutCount)} paket yang stoknya habis`}
        </button>
      )}
    </div>
  );
}
