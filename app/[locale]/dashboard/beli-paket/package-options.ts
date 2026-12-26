import type { PackageDef } from "@/app/lib/packages";

/**
 * Satu entri per model (atau kombinasi model), berisi semua pilihan kuotanya
 * dari yang termurah. Masa aktif boleh berbeda antar pilihan.
 */
export function packageModels(packages: PackageDef[]) {
  const groups = new Map<string, PackageDef[]>();
  for (const pkg of packages) {
    const key = JSON.stringify([...pkg.allowedModels].sort());
    groups.set(key, [...(groups.get(key) ?? []), pkg]);
  }
  return [...groups].map(([key, items]) => {
    const sorted = items.sort((a, b) => a.price - b.price || Number(a.tokenQuota - b.tokenQuota));
    const rated = sorted.filter((pkg) => pkg.price > 0 && pkg.tokenQuota > 0n);
    return {
      key,
      allowedModels: sorted[0].allowedModels,
      options: sorted.map((pkg) => ({
        pkg,
        perMillion: pkg.tokenQuota > 0n ? pkg.price * 1_000_000 / Number(pkg.tokenQuota) : null,
        // Hanya satu pemenang mutlak yang diberi label, dibandingkan tanpa pembulatan.
        lowestUnit: rated.length > 1 && rated.includes(pkg) && rated.every((other) => other === pkg
          || BigInt(pkg.price) * other.tokenQuota < BigInt(other.price) * pkg.tokenQuota),
      })),
    };
  });
}

export function packageModelTitle(id: string) {
  const match = id.match(/^deepseek-v([\d.]+)-flash(?:-(\d+))?(-uncensored)?$/i);
  if (match) return [`DeepSeek V${match[1]} Flash`, match[2]].filter(Boolean).join(" ");
  return id;
}

const words: Record<string, string> = {
  deepseek: "DeepSeek", glm: "GLM", kimi: "Kimi", gemini: "Gemini", claude: "Claude", minimax: "MiniMax", "9inf": "9inf",
};

/** "claude-sonnet-5-5" menjadi "Claude Sonnet 5.5". ID yang tidak dikenali tampil apa adanya. */
export function modelName(id: string) {
  const slug = id.slice(id.lastIndexOf("/") + 1);
  if (!/^(9inf-)?(deepseek|glm|kimi|gemini|claude|minimax|qwen)/i.test(slug) || slug.includes(":")) return id;
  return slug
    .replace(/-(\d)-(\d)(?=-|$)/g, "-$1.$2")
    .split("-")
    .map((word) => words[word.toLowerCase()]
      ?? (/^\d+[a-z]+$/i.test(word) ? word.toUpperCase() : word.charAt(0).toUpperCase() + word.slice(1)))
    .join(" ");
}
