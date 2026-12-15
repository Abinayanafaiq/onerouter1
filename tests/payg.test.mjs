import { test } from "node:test";
import assert from "node:assert/strict";
import { calculateCost, mergeUsage, reportedCacheTokens } from "../app/lib/payg.ts";
import { toModelCardData } from "../app/lib/model-card-data.ts";

const usage = {
  inputTokens: 10_000,
  cachedInputTokens: 8_000,
  outputTokens: 1_000,
  inputPricePerMillion: 10_000,
  cachedInputPricePerMillion: 2_000,
  outputPricePerMillion: 30_000,
};

test("token cache hanya ditagih sekali", () => {
  assert.deepEqual(calculateCost(usage), {
    cachedInputTokens: 8_000,
    cachedInputCost: 16,
    inputCost: 36,
    outputCost: 30,
    totalCost: 66,
  });
});

test("tarif kosong mengikuti harga biasa, tarif nol tetap gratis", () => {
  for (const [rate, total] of [[null, 130], [0, 50]]) {
    const model = { ...usage, cachedInputPricePerMillion: rate };
    assert.equal(calculateCost(model).totalCost, total);
    assert.equal(toModelCardData(model).cachedInputPricePerMillion, rate ?? 10_000);
  }
});

test("tanpa laporan cache yang valid, seluruh input dikenakan tarif biasa", () => {
  for (const count of [undefined, null, 0, -1, 0.5, NaN, Infinity, "8000"]) {
    assert.equal(calculateCost({ ...usage, cachedInputTokens: count }).totalCost, 130);
  }
});

test("jumlah cache dibatasi hingga total input", () => {
  const cost = calculateCost({ ...usage, cachedInputTokens: 20_000 });
  assert.equal(cost.cachedInputTokens, 10_000);
  assert.equal(cost.totalCost, 50);
});

test("laporan penggunaan parsial dan berulang tidak dijumlahkan dua kali", () => {
  for (const cache of [{ prompt_tokens_details: { cached_tokens: 8_000 } }, { prompt_cache_hit_tokens: 8_000 }]) {
    let totals = mergeUsage({}, { prompt_tokens: 10_000, ...cache });
    totals = mergeUsage(totals, cache);
    totals = mergeUsage(totals, { completion_tokens: 1_000 });
    assert.deepEqual(totals, {
      prompt_tokens: 10_000, completion_tokens: 1_000,
      prompt_tokens_details: { cached_tokens: 8_000 },
    });
  }
});

test("nilai nol eksplisit menggantikan laporan sebelumnya", () => {
  const totals = mergeUsage({ prompt_tokens_details: { cached_tokens: 100 } }, {
    prompt_tokens_details: { cached_tokens: 0 }, prompt_cache_hit_tokens: 100,
  });
  assert.equal(totals.prompt_tokens_details.cached_tokens, 0);
});
test("cache yang dilaporkan dibedakan dari data kosong atau tidak valid", () => {
  assert.equal(reportedCacheTokens({ prompt_tokens_details: { cached_tokens: 4800 } }), 4800);
  assert.equal(reportedCacheTokens({ prompt_cache_hit_tokens: 0 }), 0);
  assert.equal(reportedCacheTokens({ prompt_tokens_details: { cached_tokens: -1 } }), undefined);
  assert.equal(reportedCacheTokens({}), undefined);
});
