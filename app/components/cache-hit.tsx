type CacheUsage = {
  inputTokens: number;
  cachedInputTokens: number;
};

export function cacheRate(row: CacheUsage, locale: string) {
  if (!row.inputTokens) return "—";
  const ratio = row.cachedInputTokens / row.inputTokens;
  const format = (value: number) =>
    value.toLocaleString(locale, { style: "percent", maximumFractionDigits: 1 });
  if (ratio > 0 && ratio < 0.001) return "<" + format(0.001);
  if (ratio < 1 && ratio > 0.999) return ">" + format(0.999);
  return format(ratio);
}

export function CacheHit({ row, locale }: { row: CacheUsage; locale: string }) {
  return (
    <>
      <span className={row.cachedInputTokens > 0 ? "text-emerald-400" : "text-muted-foreground"}>
        {row.cachedInputTokens.toLocaleString(locale)}
      </span>
      <span className="ml-2 text-[11px] text-muted-foreground">{cacheRate(row, locale)}</span>
    </>
  );
}
