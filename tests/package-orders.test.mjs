import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";
import * as expiry from "../app/lib/pending-expiry.ts";
import * as unlimited from "../app/lib/unlimited.ts";

// Jalankan package-orders asli dengan database tiruan.
function fixture({ unpaid = null, plan = null, cancelled = [] } = {}) {
  const steps = [];
  const tx = {
    package: {
      updateMany: async () => { steps.push("potong stok"); return { count: 1 }; },
      update: async ({ where, data }) => { steps.push(`stok ${where.id} +${data.stock.increment}`); },
    },
    order: {
      findFirst: async ({ where }) => {
        if (where.apiKey) { steps.push("cek plan"); tx.where = where; return plan; }
        steps.push("cek pesanan"); tx.where = where; return unpaid;
      },
      updateManyAndReturn: async () => cancelled,
      create: async ({ data }) => { steps.push("buat pesanan"); return data; },
    },
  };
  const mock = {
    "./prisma": { prisma: { $transaction: (fn) => fn(tx) } },
    "./order-approval": { WALLET_TOPUP_PACKAGE_ID: "wallet-topup" },
    "./unlimited": unlimited, "./plan-stock": { lockPlanOwner: async () => { steps.push("kunci akun"); } }, "./pending-expiry": expiry,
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

const planPkg = { ...pkg, id: "plan", productType: "UNLIMITED", allowedModels: ["m"] };
const extension = { userId: "u", apiKeyId: "k", productTypeSnapshot: unlimited.PLAN_EXTENSION };
const active = { apiKey: { last4: "abcd", expiresAt: new Date(Date.now() + 60_000) } };

test("perpanjangan plan tidak memotong stok dan hanya untuk plan aktif yang dibeli sendiri", async () => {
  const { orders, steps, tx } = fixture({ plan: active });
  await orders.createPackageOrder(planPkg, extension);
  assert.deepEqual(steps, ["kunci akun", "cek pesanan", "cek plan", "buat pesanan"]);
  assert.equal(tx.where.packageId, "plan");
  assert.deepEqual(tx.where.paymentMethod, { not: "ADMIN_GRANT" });
  assert.equal(tx.where.apiKey.id, "k");
  assert.equal(tx.where.apiKey.userId, "u");
});

test("perpanjangan ditolak kalau plan sudah berakhir atau masih ada pesanan plan yang belum dibayar", async () => {
  const ended = fixture();
  await assert.rejects(ended.orders.createPackageOrder(planPkg, extension), { message: ended.orders.PLAN_NOT_EXTENDABLE });
  const waiting = fixture({ plan: active, unpaid: { id: "o" } });
  await assert.rejects(waiting.orders.createPackageOrder(planPkg, extension), { message: waiting.orders.PLAN_PENDING });
  assert.ok(![...ended.steps, ...waiting.steps].includes("buat pesanan"));
});

test("pembatalan mengembalikan stok paket dan plan, tetapi tidak untuk perpanjangan", async () => {
  const row = (packageId, productTypeSnapshot) => ({ packageId, productTypeSnapshot, paymentMethod: "SUMOPOD" });
  const { orders, steps } = fixture({ cancelled: [row("p", "TOKEN_PACKAGE"), row("plan", "UNLIMITED"), row("plan", "UNLIMITED_EXTEND")] });
  assert.deepEqual(await orders.cancelPending({}), { count: 3 });
  assert.deepEqual(steps, ["stok p +1", "stok plan +1"]);
});
