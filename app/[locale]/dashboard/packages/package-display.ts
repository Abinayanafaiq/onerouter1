type PackageState = {
  enabled: boolean;
  isActive: boolean;
  expiresAt: Date | null;
  tokenQuota: bigint;
  tokenUsed: bigint;
};

export function packageStatus(key: PackageState, now: Date) {
  if (!key.enabled || !key.isActive) return "statusDisabled";
  if (key.expiresAt && key.expiresAt <= now) return "statusExpired";
  if (key.tokenUsed >= key.tokenQuota) return "statusQuotaExhausted";
  return "statusActive";
}

export function quotaLeft(key: PackageState) {
  const remaining = key.tokenQuota > key.tokenUsed ? key.tokenQuota - key.tokenUsed : 0n;
  const percent = key.tokenQuota > 0n ? Number(remaining) / Number(key.tokenQuota) * 100 : 0;
  return { remaining, percent: Math.min(100, percent) };
}

export function packageHeading(name: string, models: string[]) {
  const id = models.length === 1 ? models[0] : "";
  const source = name.trim() || id;
  const deepseek = source.match(/^deepseek-v([\d.]+)-flash(?:-(\d+))?(-uncensored)?(:fast)?$/i);
  if (deepseek) {
    const variant = [deepseek[2], deepseek[3] && "Uncensored", deepseek[4] && "Fast"].filter(Boolean).join(" · ");
    return { title: `DeepSeek V${deepseek[1]} Flash`, subtitle: variant };
  }
  const qwen = source.match(/^(?:qwen\/)?qwen([\d.]+)-(\d+)b(-abliterated)?$/i);
  if (qwen) return { title: `Qwen${qwen[1]} ${qwen[2]}B`, subtitle: qwen[3] ? "Abliterated" : "" };
  return { title: source, subtitle: id === source ? "" : id };
}
