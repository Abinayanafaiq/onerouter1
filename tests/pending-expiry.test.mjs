import { test } from "node:test";
import assert from "node:assert/strict";
import { canAdminCancel, canBuyerCancel, expiredOrders, payableOrders, paymentCutoff } from "../app/lib/pending-expiry.ts";

const now = Date.parse("2026-12-23T09:00:00Z");

test("link yang baru mati masih diberi jeda lima menit untuk webhook", () => {
  assert.equal(paymentCutoff(now).toISOString(), "2026-12-23T08:55:00.000Z");
});

test("order plan dan paket via Sumopod yang link-nya sudah mati dibatalkan, top up dan paket lama tidak", () => {
  assert.deepEqual(expiredOrders(now), {
    paymentMethod: "SUMOPOD",
    AND: [
      { OR: [
        { productTypeSnapshot: { in: ["UNLIMITED", "UNLIMITED_EXTEND"] } },
        { productTypeSnapshot: { not: null }, createdAt: { gte: new Date("2026-12-21T09:00:00Z") } },
      ] },
      { OR: [
        { sumopodExpiredAt: { lt: new Date("2026-12-23T08:55:00Z") } },
        { sumopodExpiredAt: null, createdAt: { lt: new Date("2026-12-22T08:55:00Z") } },
      ] },
    ],
  });
});

test("order dianggap masih bisa dibayar selama link-nya hidup", () => {
  assert.deepEqual(payableOrders(now), {
    status: "PENDING",
    paymentMethod: { in: ["SUMOPOD", "PAKASIR"] },
    OR: [
      { sumopodExpiredAt: { gte: new Date("2026-12-23T08:55:00Z") } },
      { pakasirExpiredAt: { gte: new Date("2026-12-23T08:55:00Z") } },
      { sumopodExpiredAt: null, pakasirExpiredAt: null, createdAt: { gte: new Date("2026-12-22T08:55:00Z") } },
    ],
  });
});

test("admin hanya bisa membatalkan order pending yang belum memotong saldo", () => {
  assert.equal(canAdminCancel({ status: "PENDING", paymentMethod: "SUMOPOD" }), true);
  assert.equal(canAdminCancel({ status: "PENDING", paymentMethod: "TOKS" }), false);
  assert.equal(canAdminCancel({ status: "APPROVED", paymentMethod: "SUMOPOD" }), false);
});

test("pembeli hanya bisa membatalkan order pending yang dibayar lewat link", () => {
  for (const paymentMethod of ["SUMOPOD", "PAKASIR"]) {
    assert.equal(canBuyerCancel({ status: "PENDING", paymentMethod }), true);
    assert.equal(canBuyerCancel({ status: "APPROVED", paymentMethod }), false);
  }
  for (const paymentMethod of ["TOKS", "MANUAL", "ADMIN_GRANT"]) {
    assert.equal(canBuyerCancel({ status: "PENDING", paymentMethod }), false);
  }
});
