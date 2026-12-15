import { test } from "node:test";
import assert from "node:assert/strict";
import { parsePaygModel } from "../app/lib/payg-model-input.ts";

const base = {
  name: " Model baru ", provider: "Penyedia", modelId: " test-model ",
  inputPricePerMillion: 1200, outputPricePerMillion: 2400,
};

test("model baru nonaktif, ID master mengikuti ID publik, cache mengikuti harga input", () => {
  const { data } = parsePaygModel(base);
  assert.equal(data.modelId, "test-model");
  assert.equal(data.masterId, data.modelId);
  assert.equal(data.name, "Model baru");
  assert.equal(data.cachedInputPricePerMillion, null);
  assert.equal(data.enabled, false);
  assert.equal(data.supportsStreaming, true);
});

test("ID upstream, cache gratis, harga desimal dan status eksplisit dipertahankan", () => {
  const { data } = parsePaygModel({
    ...base, masterId: "vendor/model-v2", enabled: true, supportsImages: true,
    cachedInputPricePerMillion: 0, inputPricePerMillion: 0.0001, id: "ignored",
  });
  assert.equal(data.masterId, "vendor/model-v2");
  assert.equal(data.cachedInputPricePerMillion, 0);
  assert.equal(data.inputPricePerMillion, 0.0001);
  assert.equal(data.enabled, true);
  assert.equal(data.supportsImages, true);
  assert.ok(!("id" in data));
});

test("tolak harga yang kosong, negatif, tidak numerik atau di luar presisi kolom", () => {
  for (const key of ["inputPricePerMillion", "outputPricePerMillion", "cachedInputPricePerMillion"]) {
    for (const value of [-1, "", "0", true, NaN, Infinity, 0.00001, 100_000_000]) {
      assert.ok(parsePaygModel({ ...base, [key]: value }).error);
    }
  }
  assert.ok(parsePaygModel({ ...base, inputPricePerMillion: null }).error);
  assert.ok(parsePaygModel({ ...base, outputPricePerMillion: undefined }).error);
});

test("tolak identitas, urutan, dan status yang tidak valid", () => {
  for (const fields of [
    { name: "  " }, { provider: 1 }, { modelId: "dua kata" }, { masterId: {} },
    { modelId: "constructor" }, { sort: 1.5 }, { sort: 2147483648 },
    { enabled: "false" }, { supportsImages: 1 },
  ]) assert.ok(parsePaygModel({ ...base, ...fields }).error);
  for (const input of [null, [], ""]) assert.ok(parsePaygModel(input).error);
});
