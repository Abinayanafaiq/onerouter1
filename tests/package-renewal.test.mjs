import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";
import * as unlimited from "../app/lib/unlimited.ts";

const DAY = 86_400_000;

// approvePaidOrder asli dengan database tiruan: satu order perpanjangan yang sudah dibayar.
async function renew(expiresAt, snapshot = { durationHoursSnapshot: 168 }) {
  const saved = {};
  const key = { id: "k", userId: "u", billingMode: "TOKEN_PACKAGE", expiresAt, deletedAt: null };
  const order = {
    id: "o", userId: "u", packageId: "p", amount: 1, status: "PENDING", apiKeyId: "k",
    productTypeSnapshot: "TOKEN_PACKAGE", tokenQuotaSnapshot: 500n, ...snapshot,
  };
  const tx = {
    order: { updateMany: async () => ({ count: 1 }), update: async ({ data }) => { saved.order = data; } },
    apiKey: { findUnique: async () => key, update: async ({ data }) => { saved.key = data; } },
  };
  const mock = {
    "./prisma": { prisma: {
      order: { findUnique: async () => order },
      package: { findUnique: async () => ({ id: "p", productType: "TOKEN_PACKAGE", tokenQuota: 500n, durationDays: 7, isPromo: false, allowedModels: [] }) },
      $transaction: fn => fn(tx),
    } },
    "@prisma/client": { Prisma: {} }, "./apikey": {}, "./wallet": {}, "./plan-stock": {}, "./unlimited": unlimited,
  };
  const code = ts.transpileModule(readFileSync(new URL("../app/lib/order-approval.ts", import.meta.url), "utf8"), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText;
  const exp = {};
  new Function("require", "exports", "console", code)(name => mock[name], exp, { log() {}, error() {} });
  assert.equal((await exp.approvePaidOrder("o", "tes")).ok, true);
  assert.deepEqual([saved.key.tokenQuota, saved.key.tokenUsed], [500n, 0]);
  assert.equal(saved.order.expiresAt, saved.key.expiresAt);
  return Math.round((saved.key.expiresAt - Date.now()) / DAY * 100) / 100;
}

test("perpanjangan paket aktif 7 hari sejak dibayar, sisa hari lama tidak ditumpuk", async () => {
  assert.equal(await renew(new Date(Date.now() + 3 * DAY)), 7);
  assert.equal(await renew(new Date(Date.now() - 2 * DAY)), 7);
  assert.equal(await renew(null), 7);
});

test("durasi mengikuti yang berlaku saat order dibuat", async () => {
  assert.equal(await renew(new Date(Date.now() + DAY), { durationHoursSnapshot: 24 * 14 }), 14);
});

test("perpanjangan tidak pernah memendekkan masa aktif yang sudah lebih panjang", async () => {
  assert.equal(await renew(new Date(Date.now() + 12 * DAY)), 12);
});
