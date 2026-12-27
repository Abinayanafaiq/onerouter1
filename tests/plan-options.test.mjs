import assert from "node:assert/strict";
import { test } from "node:test";
import { availableOffers, groupPlans, planModels, selectedPlan } from "../app/[locale]/dashboard/beli-plan/plan-options.ts";

const model = "deepseek-v4.1-flash-1214:unli";
const plans = [1, 2].map(n => ({
  id: "plan" + n, allowedModels: [model], name: model, durationDays: 1,
  description: null, price: 15000 * n, toksPrice: 15 * n,
}));
const limits = new Map([["plan1", 1], ["plan2", 2]]);
const stock = new Map([["plan1", { available: 0 }], ["plan2", { available: 3 }]]);
const enabled = new Set([model, "other"]);

test("pilihan kapasitas mempertahankan ID checkout, harga, dan stok masing-masing", () => {
  const [group] = groupPlans(plans, enabled, limits, stock);
  assert.equal(group.options.length, 2);
  const first = selectedPlan(group.options);
  assert.equal(first.id, "plan2");
  assert.equal(first.price, 30000);
  assert.equal(first.toksPrice, 30);
  assert.equal(first.available, 3);
  const sold = selectedPlan(group.options, "plan1");
  assert.equal(sold.limit, 1);
  assert.equal(sold.price, 15000);
  assert.equal(sold.available, 0);
});

test("hanya gabungkan daftar model dan durasi yang sama, termasuk jika urutan model berbeda", () => {
  const groups = groupPlans([
    ...plans,
    { ...plans[0], id: "long", durationDays: 7 },
    { ...plans[0], id: "multi1", allowedModels: [model, "other"] },
    { ...plans[1], id: "multi2", allowedModels: ["other", model] },
  ], enabled, limits, stock);
  assert.deepEqual(groups.map(g => g.options.map(o => o.id)), [["plan1", "plan2"], ["long"], ["multi1", "multi2"]]);
  assert.equal(groups[1].days, 7);
});

test("model nonaktif atau batas kosong tidak dapat dibeli walau stok ada", () => {
  for (const [models, config] of [[new Set(), limits], [enabled, new Map()]]) {
    const [group] = groupPlans(plans, models, config, stock);
    assert.equal(group.options[1].ready, false);
    assert.equal(group.options[1].available, 3);
  }
  const [empty] = groupPlans(plans, enabled, limits, new Map());
  assert.equal(selectedPlan(empty.options).available, 0);
  assert.deepEqual(groupPlans([], enabled, limits, stock), []);
});

test("promo slot hanya memuat plan yang siap dan masih ada stok, dari yang termurah", () => {
  const long = { ...plans[0], id: "long", durationDays: 7, price: 20000 };
  const all = new Map([...stock, ["long", { available: 1 }]]);
  const caps = new Map([...limits, ["long", 1]]);
  const offers = availableOffers(groupPlans([...plans, long], enabled, caps, all));
  assert.deepEqual(offers.map(o => [o.id, o.days, o.available]), [["long", 7, 1], ["plan2", 1, 3]]);
  assert.deepEqual(availableOffers(groupPlans(plans, new Set(), limits, stock)), []);
  assert.deepEqual(availableOffers(groupPlans(plans, enabled, limits, new Map())), []);
});

test("masa aktif milik satu model digabung, model yang masih ada stok tampil lebih dulu", () => {
  const other = { ...plans[0], id: "other", allowedModels: ["other"] };
  const long = { ...plans[0], id: "long", durationDays: 7 };
  const models = planModels(groupPlans([other, long, ...plans], enabled, new Map([...limits, ["other", 1], ["long", 1]]), stock));
  assert.deepEqual(models.map(m => m.models), [[model], ["other"]]);
  assert.deepEqual(models[0].durations.map(d => [d.days, d.options.map(o => o.id)]), [[1, ["plan1", "plan2"]], [7, ["long"]]]);
  assert.deepEqual(planModels([]), []);
});
