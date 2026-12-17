import assert from "node:assert/strict";
import { test } from "node:test";
import { packageHeading, packageStatus, quotaLeft } from "../app/[locale]/dashboard/packages/package-display.ts";

const now = new Date("2026-12-17T12:00:00Z");
const active = {
  enabled: true,
  isActive: true,
  expiresAt: null,
  tokenQuota: 20_000_000n,
  tokenUsed: 7_200_000n,
};

test("package progress shows remaining quota, including exhausted and zero quotas", () => {
  assert.deepEqual(quotaLeft(active), { remaining: 12_800_000n, percent: 64 });
  assert.deepEqual(quotaLeft({ ...active, tokenUsed: 21_000_000n }), { remaining: 0n, percent: 0 });
  assert.deepEqual(quotaLeft({ ...active, tokenQuota: 0n, tokenUsed: 0n }), { remaining: 0n, percent: 0 });
});

test("only enabled, unexpired packages with quota count as active", () => {
  assert.equal(packageStatus(active, now), "statusActive");
  assert.equal(packageStatus({ ...active, expiresAt: now }, now), "statusExpired");
  assert.equal(packageStatus({ ...active, tokenUsed: active.tokenQuota }, now), "statusQuotaExhausted");
  assert.equal(packageStatus({ ...active, enabled: false }, now), "statusDisabled");
  assert.equal(packageStatus({ ...active, isActive: false }, now), "statusDisabled");
});

test("package headings preserve model variants and custom names", () => {
  assert.deepEqual(packageHeading("deepseek-v4.1-flash-1017-uncensored", []), {
    title: "DeepSeek V4.1 Flash", subtitle: "1017 · Uncensored",
  });
  const model = "qwen/qwen4-35b-abliterated";
  assert.deepEqual(packageHeading("", [model]), { title: "Qwen4 35B", subtitle: "Abliterated" });
  assert.deepEqual(packageHeading("Paket Tim", [model]), { title: "Paket Tim", subtitle: model });
});
