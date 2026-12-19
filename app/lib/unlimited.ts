// Batas konkuren mengikuti konfigurasi plan. Kunci tetap membawa masa aktif
// dan daftar model miliknya sendiri. Tidak ada kuota atau biaya per request.
export const UNLIMITED = "UNLIMITED";
export const planLimitKey = (id: string) => "plan:limit:" + id;

export function validConcurrency(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 1000;
}

export function hasPlanAccess(key: {
  expiresAt: Date | null; allowedModels: string[]; deletedAt: Date | null;
}, now = new Date()) {
  return !key.deletedAt && !!key.expiresAt && key.expiresAt > now && key.allowedModels.length > 0;
}

// Total kumulatif SSE, bukan jumlah setiap chunk. Cache sudah termasuk input.
export function usageAccumulator() {
  let input = 0, output = 0, total = 0;
  const tokens = (n: unknown) => typeof n === "number" && Number.isSafeInteger(n) && n > 0 ? n : 0;
  return {
    add(usage: unknown) {
      if (!usage || typeof usage !== "object") return;
      const u = usage as Record<string, unknown>;
      input = Math.max(input, tokens(u.prompt_tokens ?? u.input_tokens));
      output = Math.max(output, tokens(u.completion_tokens ?? u.output_tokens));
      total = Math.max(total, tokens(u.total_tokens));
    },
    total: () => total || input + output,
  };
}
