import { test } from "node:test";
import assert from "node:assert/strict";
import { extendedExpiry, extensionHours, hasPlanAccess, orderTerms, rentalSlots, validConcurrency, usageAccumulator } from "../app/lib/unlimited.ts";

test("dua slot kembali sesuai jumlah masa sewa yang berakhir", () => {
  assert.equal(rentalSlots(0, "2", 2, 0).available, 0);
  assert.equal(rentalSlots(0, "2", 2, 1).available, 1);
  assert.equal(rentalSlots(0, "2", 2, 2).available, 2);
});

test("riwayat sewa berulang tidak menambah kapasitas atau membebaskan slot yang dipesan", () => {
  assert.equal(rentalSlots(2, "2", 51, 50).available, 1);
  assert.equal(rentalSlots(2, "2", 52, 50).available, 0);
  assert.equal(rentalSlots(2, "2", 53, 50).available, 0);
  assert.equal(rentalSlots(2, "0", 50, 50).available, 0);
});

test("kapasitas plan lama berasal dari sisa stok dan pesanan yang pernah mengurangi stok", () => {
  assert.deepEqual(rentalSlots(0, null, 2, 1), { capacity: 2, occupied: 1, available: 1, legacy: true });
  assert.deepEqual(rentalSlots(1, null, 1, 1), { capacity: 2, occupied: 0, available: 2, legacy: true });
});

test("tambahan waktu menerima jam atau hari bulat hingga setara 3.650 hari", () => {
  assert.equal(extensionHours(6, "hours"), 6);
  assert.equal(extensionHours(2, "days"), 48);
  assert.equal(extensionHours(3650, "days"), 87600);
  assert.equal(extensionHours(87600, "hours"), 87600);
  for (const amount of [0, -1, 0.5, "1", NaN, Infinity, 3651]) {
    assert.equal(extensionHours(amount, "days"), null);
  }
  assert.equal(extensionHours(87601, "hours"), null);
  assert.equal(extensionHours(1, "minutes"), null);
});

test("perpanjangan plan aktif mempertahankan sisa waktu", () => {
  const now = new Date("2026-10-01T08:00:00Z");
  const end = new Date("2026-10-07T22:15:32Z");
  assert.equal(extendedExpiry(end, 6, now).toISOString(), "2026-10-08T04:15:32.000Z");
});

test("plan kedaluwarsa mendapat durasi penuh dari waktu konfirmasi", () => {
  const now = new Date("2026-10-01T08:00:00Z");
  const end = new Date("2026-09-01T00:00:00Z");
  assert.equal(extendedExpiry(end, 48, now).toISOString(), "2026-10-03T08:00:00.000Z");
});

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

test("perpanjangan plan selalu satu hari, plan yang lebih panjang dihitung harga per harinya", () => {
  const plan = (durationDays, price, toksPrice = null) => ({ productType: "UNLIMITED", durationDays, price, toksPrice });
  assert.deepEqual(orderTerms(plan(1, 15_000, 15), true), { productType: "UNLIMITED_EXTEND", price: 15_000, toksPrice: 15, hours: 24 });
  assert.deepEqual(orderTerms(plan(1, 9_950), true), { productType: "UNLIMITED_EXTEND", price: 9_950, toksPrice: null, hours: 24 });
  assert.deepEqual(orderTerms(plan(7, 50_000, 50), true), { productType: "UNLIMITED_EXTEND", price: 7_200, toksPrice: 8, hours: 24 });
  assert.deepEqual(orderTerms(plan(7, 50_000, 50), false), { productType: "UNLIMITED", price: 50_000, toksPrice: 50, hours: 168 });
  const paket = { productType: "TOKEN_PACKAGE", durationDays: 5, price: 9_000, toksPrice: null };
  assert.deepEqual(orderTerms(paket, true), { productType: "TOKEN_PACKAGE", price: 9_000, toksPrice: null, hours: 120 });
});
