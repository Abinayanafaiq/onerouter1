import { test } from "node:test";
import assert from "node:assert/strict";
import { modelName, packageModels, packageModelTitle } from "../app/[locale]/dashboard/beli-paket/package-options.ts";

const small = {
  allowedModels: ["deepseek-v4.1-flash-1017-uncensored"],
  durationDays: 7,
  features: ["quota", "duration", "restriction"],
  isPromo: false,
  tokenQuota: 20_000_000n,
  price: 35_000,
};
const large = { ...small, price: 70_000, tokenQuota: 50_000_000n };

test("semua kuota satu model berkumpul dari yang termurah walau masa aktifnya beda", () => {
  const long = { ...small, price: 290_000, tokenQuota: 250_000_000n, durationDays: 14 };
  const models = packageModels([long, large, small]);
  assert.equal(models.length, 1);
  assert.deepEqual(models[0].options.map(({ pkg }) => pkg), [small, large, long]);
  assert.deepEqual(models[0].options.map(({ perMillion }) => perMillion), [1750, 1400, 1160]);
  assert.deepEqual(models[0].options.map(({ lowestUnit }) => lowestUnit), [false, false, true]);
});

test("model berbeda dipisah, urutan daftar model tidak berpengaruh", () => {
  const models = packageModels([
    { ...small, allowedModels: ["a", "b"] }, { ...large, allowedModels: ["b", "a"] }, small,
  ]);
  assert.deepEqual(models.map(({ options }) => options.length), [2, 1]);
});

test("label termurah hanya untuk satu pemenang mutlak dan dihitung tanpa pembulatan", () => {
  const labels = (...packages) => packageModels(packages)[0].options.map(({ lowestUnit }) => lowestUnit);
  assert.deepEqual(labels(small), [false]);
  assert.deepEqual(labels(small, { ...small, price: 70_000, tokenQuota: 40_000_000n }), [false, false]);
  assert.deepEqual(labels(small, { ...small, price: 69_999, tokenQuota: 40_000_000n }), [false, true]);
  assert.deepEqual(labels({ ...small, price: 0 }, { ...small, tokenQuota: 0n }, small), [false, false, false]);
});

test("nama model dirapikan dari ID, ID tak dikenal tampil apa adanya", () => {
  for (const [id, name] of [
    ["deepseek-v4.1-flash-1017-uncensored", "DeepSeek V4.1 Flash 1017 Uncensored"],
    ["9inf-deepseek-v4.1-flash", "9inf DeepSeek V4.1 Flash"],
    ["deepseek-v4-pro-0813", "DeepSeek V4 Pro 0813"],
    ["glm-5.3-flash-400k", "GLM 5.3 Flash 400K"],
    ["claude-sonnet-5-5", "Claude Sonnet 5.5"],
    ["moonshotai/kimi-k3.1-pro", "Kimi K3.1 Pro"],
    ["minimax-m3.1-flash", "MiniMax M3.1 Flash"],
    ["Qwen4-35B-A3B", "Qwen4 35B A3B"],
    ["deepseek-v4.1-flash-1214:mitra2", "deepseek-v4.1-flash-1214:mitra2"],
    ["model-khusus", "model-khusus"],
  ]) assert.equal(modelName(id), name);
  assert.equal(packageModelTitle(small.allowedModels[0]), "DeepSeek V4.1 Flash 1017");
  assert.equal(packageModelTitle("model-khusus"), "model-khusus");
});
