import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";
import * as expiry from "../app/lib/pending-expiry.ts";

// Jalankan package-orders asli dengan database tiruan.
function fixture({ unpaid = null } = {}) {
  const steps = [];
  const tx = {
    $queryRaw: async () => { steps.push("kunci akun"); return []; },
    package: { updateMany: async () => { steps.push("potong stok"); return { count: 1 }; } },
    order: {
      findFirst: async ({ where }) => { steps.push("cek pesanan"); tx.where = where; return unpaid; },
      create: async ({ data }) => { steps.push("buat pesanan"); return data; },
    },
  };
  const mock = {
    "./prisma": { prisma: { $transaction: (fn) => fn(tx) } },
    "./order-approval": { WALLET_TOPUP_PACKAGE_ID: "wallet-topup" },
    "./unlimited": { UNLIMITED: "UNLIMITED" }, "./plan-stock": {}, "./pending-expiry": expiry,
  };
  const code = ts.transpileModule(readFileSync(new URL("../app/lib/package-orders.ts", import.meta.url), "utf8"), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText;
  const orders = {};
  new Function("require", "exports", code)((name) => mock[name], orders);
  return { orders, steps, tx };
}
const pkg = { id: "p", productType: "TOKEN_PACKAGE", price: 9000, toksPrice: null, durationDays: 5, allowedModels: [] };

test("pesanan paket dibuat setelah akun dikunci dan tidak ada pesanan lain yang belum dibayar", async () => {
  const { orders, steps, tx } = fixture();
  await orders.createPackageOrder(pkg, { userId: "u" });
  assert.deepEqual(steps, ["kunci akun", "cek pesanan", "potong stok", "buat pesanan"]);
  assert.equal(tx.where.userId, "u");
  assert.deepEqual(tx.where.packageId, { not: "wallet-topup" });
});

test("pesanan kedua ditolak tanpa memotong stok", async () => {
  const { orders, steps } = fixture({ unpaid: { id: "o" } });
  await assert.rejects(orders.createPackageOrder(pkg, { userId: "u" }), (e) => orders.isOrderConflict(e) && e.message === orders.PENDING_EXISTS);
  assert.deepEqual(steps, ["kunci akun", "cek pesanan"]);
});
