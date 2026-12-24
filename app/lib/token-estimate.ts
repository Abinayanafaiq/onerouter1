import type { ModelCardData } from "./model-card-data";

export const estimateModes = ["mix", "cache", "input", "output"] as const;
export type EstimateMode = (typeof estimateModes)[number];

/** Contoh request untuk mode "mix". Ubah di sini jika pola pemakaian berubah. */
export const MIX = { inputTokens: 20_000, cachedShare: 0.9, outputTokens: 500 };

type Prices = Pick<ModelCardData,
  "inputPricePerMillion" | "cachedInputPricePerMillion" | "outputPricePerMillion">;

/** Harga rata-rata (IDR) per 1 juta token untuk satu cara menghitung. */
export function pricePerMillion(model: Prices, mode: EstimateMode): number {
  if (mode === "cache") return model.cachedInputPricePerMillion;
  if (mode === "input") return model.inputPricePerMillion;
  if (mode === "output") return model.outputPricePerMillion;
  const cached = MIX.inputTokens * MIX.cachedShare;
  const cost = cached * model.cachedInputPricePerMillion
    + (MIX.inputTokens - cached) * model.inputPricePerMillion
    + MIX.outputTokens * model.outputPricePerMillion;
  return cost / (MIX.inputTokens + MIX.outputTokens);
}

/** Jumlah token yang didapat dari sejumlah rupiah. Infinity jika gratis. */
export function tokensFor(idr: number, model: Prices, mode: EstimateMode): number {
  const price = pricePerMillion(model, mode);
  return price > 0 ? (idr / price) * 1_000_000 : Infinity;
}

/**
 * Bulatkan ke bawah agar angka yang tampil tidak pernah melebihi hasil
 * sebenarnya: 137.768.817 menjadi 137.000.000, 19.382.075 menjadi 19.300.000.
 */
export function floorTokens(tokens: number): number {
  if (tokens < 1000) return Math.floor(tokens);
  const unit = 1000 ** Math.floor(Math.log10(tokens) / 3 + 1e-9);
  const step = tokens / unit >= 100 ? unit : unit / 10;
  return Math.floor(tokens / step + 1e-9) * step;
}
