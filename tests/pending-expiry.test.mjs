import { test } from "node:test";
import assert from "node:assert/strict";
import { canAdminCancel, expiredPlanOrders, paymentCutoff } from "../app/lib/pending-expiry.ts";

const now = Date.parse("2026-12-23T09:00:00Z");

test("link yang baru mati masih diberi jeda lima menit untuk webhook", () => {
  assert.equal(paymentCutoff(now).toISOString(), "2026-12-23T08:55:00.000Z");
});

test("hanya order Unlimited via Sumopod yang link-nya sudah mati yang dibatalkan", () => {
  assert.deepEqual(expiredPlanOrders(now), {
    productTypeSnapshot: "UNLIMITED",
    paymentMethod: "SUMOPOD",
    OR: [
      { sumopodExpiredAt: { lt: new Date("2026-12-23T08:55:00Z") } },
      { sumopodExpiredAt: null, createdAt: { lt: new Date("2026-12-22T08:55:00Z") } },
    ],
  });
});

test("admin hanya bisa membatalkan order pending yang belum memotong saldo", () => {
  assert.equal(canAdminCancel({ status: "PENDING", paymentMethod: "SUMOPOD" }), true);
  assert.equal(canAdminCancel({ status: "PENDING", paymentMethod: "TOKS" }), false);
  assert.equal(canAdminCancel({ status: "APPROVED", paymentMethod: "SUMOPOD" }), false);
});
