import { test } from "node:test";
import assert from "node:assert/strict";
import { hasPlanAccess, validConcurrency, usageAccumulator } from "../app/lib/unlimited.ts";

test("plan hanya menerima batas request bilangan bulat positif", () => {
  for (const n of [1, 3, 1000]) assert.equal(validConcurrency(n), true);
  for (const n of [0, -1, 1.5, NaN, Infinity, "2", 1001, undefined]) {
    assert.equal(validConcurrency(n), false);
  }
});

test("plan butuh model dan waktu berakhir yang masih berlaku", () => {
  const now = new Date("2026-10-01T08:00:00Z");
  const plan = { expiresAt: new Date(+now + 1), allowedModels: ["model"], deletedAt: null };
  assert.equal(hasPlanAccess(plan, now), true);
  for (const revoked of [{ expiresAt: now }, { expiresAt: null }, { deletedAt: now }, { allowedModels: [] }]) {
    assert.equal(hasPlanAccess({ ...plan, ...revoked }, now), false);
  }
});

test("chunk usage berulang tidak menggandakan total atau menambahkan cache", () => {
  const usage = usageAccumulator();
  const first = { prompt_tokens: 400, prompt_tokens_details: { cached_tokens: 350 } };
  usage.add(first);
  usage.add({ completion_tokens: 60 });
  usage.add({ ...first, completion_tokens: 60, total_tokens: 460 });
  usage.add({ total_tokens: 460 });
  assert.equal(usage.total(), 460);
});

test("provider boleh melaporkan total saja atau pasangan input/output", () => {
  const usage = usageAccumulator();
  usage.add({ input_tokens: 32, output_tokens: 8, cached_tokens: 20 });
  assert.equal(usage.total(), 40);
  usage.add({ total_tokens: 41 });
  assert.equal(usage.total(), 41);
});

test("usage yang tidak ada atau tidak valid tidak diganti estimasi", () => {
  const usage = usageAccumulator();
  for (const value of [null, undefined, {}, { total_tokens: -1, input_tokens: Infinity, completion_tokens: 1.25 }]) {
    usage.add(value);
    assert.equal(usage.total(), 0);
  }
});
