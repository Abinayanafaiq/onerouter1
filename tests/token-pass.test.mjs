import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";

// Handler admin asli dengan database tiruan di memori.
function fixture() {
  const packages = new Map(), settings = new Map();
  let role = "ADMIN";
  const db = {
    $transaction: fn => fn(db),
    package: {
      findUnique: async ({ where }) => packages.get(where.id) ?? null,
      create: async ({ data }) => { const row = { id: "p" + (packages.size + 1), ...data }; packages.set(row.id, row); return row; },
      update: async ({ where, data }) => Object.assign(packages.get(where.id), data),
    },
    packageModel: { count: async ({ where }) => where.modelId.in.filter(id => id === "deepseek").length },
    setting: {
      findMany: async ({ where }) => where.key.in.flatMap(key => settings.has(key) ? [{ key, value: settings.get(key) }] : []),
      upsert: async ({ where, create }) => { settings.set(where.key, create.value); },
    },
  };
  const mock = {
    "next/server": { NextResponse: Response },
    "./prisma": { prisma: db }, "@/app/lib/prisma": { prisma: db },
    "@/app/lib/auth": { auth: async () => ({ user: { id: "a", role } }) },
    "@/app/lib/audit-log": { writeAuditLog: async () => {} },
    "@/app/lib/rate-limit": { checkRateLimit: () => ({ allowed: true }) },
  };
  function load(path) {
    const code = ts.transpileModule(readFileSync(new URL("../app/" + path + ".ts", import.meta.url), "utf8"), {
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
    }).outputText;
    const exp = {};
    new Function("require", "exports", code)(name => mock[name] ?? {}, exp);
    return exp;
  }
  mock["./unlimited"] = mock["@/app/lib/unlimited"] = load("lib/unlimited");
  mock["@/app/lib/plan-settings"] = load("lib/plan-settings");
  const create = load("api/admin/packages/route").POST, update = load("api/admin/packages/update/route").POST;
  const call = async (fn, body) => {
    const r = await fn(new Request("https://mock.invalid", { method: "POST", body: JSON.stringify(body) }));
    return { status: r.status, ...(await r.json()) };
  };
  return { packages, settings, agentic: mock["@/app/lib/plan-settings"].agenticPackages, create: b => call(create, b), update: b => call(update, b), as: r => { role = r; } };
}

const deepseek = {
  name: "DeepSeek 500jt", productType: "TOKEN_PASS", tokenQuota: "500000000", concurrency: 2,
  durationDays: 7, price: 150000, stock: 10, allowedModels: ["deepseek"],
};

test("admin membuat Token Pass: tersimpan sebagai paket token dengan batas bersamaan", async () => {
  const f = fixture();
  assert.equal((await f.create(deepseek)).status, 200);
  const p = f.packages.get("p1");
  assert.deepEqual([p.productType, p.tokenQuota, p.durationDays, p.stock], ["TOKEN_PACKAGE", 500_000_000n, 7, 10]);
  assert.deepEqual([...f.settings], [["plan:limit:p1", "2"]]);
});

test("Token Pass menolak batas, kuota, harga, dan model yang tidak valid", async () => {
  const f = fixture();
  for (const bad of [{ concurrency: 0 }, { concurrency: undefined }, { tokenQuota: "0" }, { price: 0 }, { allowedModels: [] }, { allowedModels: ["mati"] }]) {
    assert.equal((await f.create({ ...deepseek, ...bad })).status, 400, JSON.stringify(bad));
  }
  f.as("USER");
  assert.equal((await f.create(deepseek)).status, 403);
  assert.equal(f.packages.size, 0);
  assert.equal(f.settings.size, 0);
});

test("admin mengubah batas dan stok, tipe Token Pass tidak bisa ditukar dengan paket biasa", async () => {
  const f = fixture();
  await f.create(deepseek);
  await f.create({ ...deepseek, productType: "TOKEN_PACKAGE" });
  assert.equal((await f.update({ id: "p1", productType: "TOKEN_PASS", concurrency: 5, stock: 20 })).status, 200);
  assert.equal(f.settings.get("plan:limit:p1"), "5");
  assert.deepEqual([f.packages.get("p1").stock, f.packages.get("p1").productType], [20, "TOKEN_PACKAGE"]);
  assert.equal((await f.update({ id: "p1", concurrency: 3 })).status, 200);
  assert.equal((await f.update({ id: "p1", concurrency: 1001 })).status, 400);
  assert.equal((await f.update({ id: "p1", productType: "TOKEN_PACKAGE" })).status, 400);
  assert.equal((await f.update({ id: "p2", productType: "TOKEN_PASS", concurrency: 2 })).status, 400);
  assert.equal((await f.update({ id: "p2", productType: "TOKEN_PACKAGE", stock: 3 })).status, 200);
  assert.deepEqual([...f.settings], [["plan:limit:p1", "3"]]);
});

test("tanda khusus agentic disimpan di Setting, bisa dimatikan, dan tidak mengubah paket lama", async () => {
  const f = fixture();
  const token = { name: "Paket 100jt", productType: "TOKEN_PACKAGE", tokenQuota: "100000000", durationDays: 5, price: 15000, stock: 10 };
  assert.equal((await f.create(token)).status, 200);
  assert.equal(f.settings.size, 0);
  assert.equal((await f.create({ ...token, agentic: true })).status, 200);
  assert.deepEqual([...f.settings], [["plan:agentic:p2", "1"]]);
  assert.deepEqual([...await f.agentic(["p1", "p2"])], ["p2"]);

  assert.equal((await f.update({ id: "p2", agentic: "ya" })).status, 400);
  assert.equal((await f.update({ id: "p2", stock: 3 })).status, 200);
  assert.deepEqual([...await f.agentic(["p2"])], ["p2"]);
  assert.equal((await f.update({ id: "p2", agentic: false })).status, 200);
  assert.equal((await f.agentic(["p2"])).size, 0);
  assert.equal((await f.update({ id: "p1", agentic: true })).status, 200);
  assert.deepEqual([...await f.agentic(["p1", "p2"])], ["p1"]);
});
