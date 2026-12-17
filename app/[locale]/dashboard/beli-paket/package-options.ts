import type { PackageDef } from "@/app/lib/packages";

export function packageOptions(packages: PackageDef[]) {
  const groups = new Map<string, PackageDef[]>();
  for (const pkg of packages) {
    const key = JSON.stringify([[...pkg.allowedModels].sort(), pkg.durationDays]);
    const options = groups.get(key) ?? [];
    options.push(pkg);
    groups.set(key, options);
  }
  return [...groups.values()].map((options) => {
    options.sort((a, b) => a.price - b.price);
    const first = options[0];
    const lowest = options.length > 1 && first.price < options[1].price;
    // enrich() lists quota, duration, then the model restriction when present.
    // Keep legacy benefits and limits distinct when comparing rates.
    const baselines = new Map<string, PackageDef>();
    return options.map((pkg) => {
      const features = pkg.features.slice(pkg.allowedModels.length ? 3 : 2);
      const terms = JSON.stringify([pkg.isPromo, features]);
      const base = baselines.get(terms);
      if (!base && pkg.tokenQuota > 0n) baselines.set(terms, pkg);

      return {
        pkg,
        features,
        lowestPrice: lowest && pkg === first,
        perMillion: pkg.tokenQuota > 0n ? pkg.price * 1_000_000 / Number(pkg.tokenQuota) : null,
        savings: base ? savingsPercent(base, pkg) : 0,
      };
    });
  });
}

// Compare exact unit costs against the least expensive equivalent package.
// Round down so the displayed saving never exceeds the actual reduction.
function savingsPercent(base: PackageDef, pkg: PackageDef) {
  if (base.price <= 0 || pkg.price <= 0 || pkg.tokenQuota <= 0n) return 0;
  const reference = BigInt(base.price) * pkg.tokenQuota;
  const difference = reference - BigInt(pkg.price) * base.tokenQuota;
  return difference > 0n ? Number(difference * 100n / reference) : 0;
}

export function packageModelTitle(id: string) {
  const match = id.match(/^deepseek-v([\d.]+)-flash(?:-(\d+))?(-uncensored)?$/i);
  if (match) return [`DeepSeek V${match[1]} Flash`, match[2]].filter(Boolean).join(" ");
  return id;
}
