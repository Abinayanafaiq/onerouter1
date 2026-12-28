import { test } from "node:test";
import assert from "node:assert/strict";
import { ownerPatchError, packageModelAllowed } from "../app/lib/api-key-policy.ts";

const paket = { billingMode: "TOKEN_PACKAGE", isActive: true };

test("pemilik key paket tidak bisa mengubah model, masa aktif, atau batas request", () => {
  for (const patch of [
    { allowedModels: ["claude-sonnet-5-5"] },
    { allowedModels: [] },
    { expiresAt: null },
    { expiresAt: new Date("2030-01-01") },
    { rateLimit: null },
    { rateLimit: 100_000 },
    { enabled: true, allowedModels: ["glm-5.3"] },
  ]) {
    assert.ok(ownerPatchError(paket, patch), JSON.stringify(patch));
    assert.ok(ownerPatchError({ ...paket, billingMode: "LEGACY" }, patch));
  }
});

test("nama dan tombol aktif key paket tetap bisa diubah, key PAYG bebas diatur", () => {
  assert.equal(ownerPatchError(paket, { enabled: false }), null);
  assert.equal(ownerPatchError(paket, { name: "laptop", ipWhitelist: [] }), null);
  assert.equal(ownerPatchError({ billingMode: "PAYG", isActive: true }, { allowedModels: [], expiresAt: null, rateLimit: 10 }), null);
});

test("key yang dikunci admin tidak bisa dihidupkan pemiliknya", () => {
  assert.ok(ownerPatchError({ ...paket, isActive: false }, { enabled: true }));
  assert.ok(ownerPatchError({ billingMode: "PAYG", isActive: false }, { enabled: true }));
});

test("key paket hanya memakai model yang dibeli", () => {
  const flash = { modelId: "deepseek-v4.1-flash-1214", upstreamId: "up-1214" };
  const claude = { modelId: "claude-sonnet-5-5", upstreamId: "up-claude" };
  assert.equal(packageModelAllowed([flash.modelId], flash, false), true);
  assert.equal(packageModelAllowed(["up-1214"], flash, false), true);
  assert.equal(packageModelAllowed(["up-1214"], flash, true), false);
  assert.equal(packageModelAllowed([flash.modelId], claude, false), false);
  assert.equal(packageModelAllowed([], claude, false), true);
  assert.equal(packageModelAllowed([], claude, true), false);
});
