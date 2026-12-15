// OpenAI-compatible usage reports cumulative totals. Cached tokens are a subset of prompt_tokens.
export type UpstreamUsage = {
  prompt_tokens?: number;
  completion_tokens?: number;
  prompt_tokens_details?: { cached_tokens?: number };
  prompt_cache_hit_tokens?: number;
};

function tokenCount(value: unknown): number | undefined {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : undefined;
}

export function reportedCacheTokens(usage: UpstreamUsage): number | undefined {
  return tokenCount(usage.prompt_tokens_details?.cached_tokens)
    ?? tokenCount(usage.prompt_cache_hit_tokens);
}

export function mergeUsage(previous: UpstreamUsage, usage: UpstreamUsage): UpstreamUsage {
  const cached = reportedCacheTokens(usage) ?? previous.prompt_tokens_details?.cached_tokens;
  return {
    prompt_tokens: tokenCount(usage.prompt_tokens) ?? previous.prompt_tokens,
    completion_tokens: tokenCount(usage.completion_tokens) ?? previous.completion_tokens,
    ...(cached !== undefined && { prompt_tokens_details: { cached_tokens: cached } }),
  };
}

export type PaygUsage = {
  inputTokens: number;
  cachedInputTokens?: number;
  outputTokens: number;
  inputPricePerMillion: number;
  cachedInputPricePerMillion: number | null;
  outputPricePerMillion: number;
};

export function calculateCost(usage: PaygUsage) {
  const { inputTokens, inputPricePerMillion, cachedInputPricePerMillion, outputTokens, outputPricePerMillion } = usage;
  const cachedInputTokens = Math.min(inputTokens, tokenCount(usage.cachedInputTokens) ?? 0);
  const cacheRate = cachedInputPricePerMillion ?? inputPricePerMillion;
  const cachedInputCost = (cachedInputTokens / 1_000_000) * cacheRate;
  // Preserve the existing API contract: inputCost includes the cached portion.
  const inputCost = cacheRate === inputPricePerMillion
    ? (inputTokens / 1_000_000) * inputPricePerMillion
    : ((inputTokens - cachedInputTokens) / 1_000_000) * inputPricePerMillion + cachedInputCost;
  const outputCost = (outputTokens / 1_000_000) * outputPricePerMillion;
  return { cachedInputTokens, cachedInputCost, inputCost, outputCost, totalCost: inputCost + outputCost };
}
