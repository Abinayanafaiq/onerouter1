import { test } from "node:test";
import assert from "node:assert/strict";
import { packageOptions, packageModelTitle } from "../app/[locale]/dashboard/beli-paket/package-options.ts";

const small = {
  allowedModels: ["deepseek-v4.1-flash-1017-uncensored"],
  durationDays: 7,
  features: ["quota", "duration", "restriction"],
  isPromo: false,
  tokenQuota: 20_000_000n,
  price: 35_000,
};
const large = { ...small, price: 70_000, tokenQuota: 50_000_000n };

test("tarif per juta dan penghematan dihitung dari harga paket termurah", () => {
  const [[a, b]] = packageOptions([large, small]);
  assert.equal(a.lowestPrice, true);
  assert.equal(a.perMillion, 1750);
  assert.equal(b.perMillion, 1400);
  assert.equal(b.savings, 20);
  assert.equal(packageModelTitle(small.allowedModels[0]), "DeepSeek V4.1 Flash 1017");
  assert.equal(packageModelTitle("model-khusus"), "model-khusus");
});

test("paket beda model, masa aktif, fitur, atau status promo tidak saling dibandingkan", () => {
  for (const change of [
    { allowedModels: ["deepseek-v4.1-flash-1214"] },
    { durationDays: 14 },
    { features: [...large.features, "Limit request 20/menit"] },
    { isPromo: true },
  ]) {
    const options = packageOptions([small, { ...large, ...change }]).flat();
    assert.equal(options.length, 2);
    assert.ok(options.every(({ savings }) => savings === 0));
  }
});

test("perbandingan memakai kuota asli dan tidak membulatkan penghematan ke atas", () => {
  const [[a, b, c]] = packageOptions([
    { ...small, tokenQuota: 0n }, small, { ...large, price: 70_001 },
  ]);
  assert.equal(a.perMillion, null);
  assert.equal(b.lowestPrice, false);
  assert.equal(c.savings, 19);
});
