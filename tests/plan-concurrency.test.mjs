import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as crypto from "node:crypto";
import ts from "typescript";

const flush = () => new Promise(resolve => setImmediate(resolve));

// Jalankan handler asli tanpa Next.js, kredensial, atau akses jaringan.
// Simulasikan waktu dan antrean transaksi satu baris seperti di PostgreSQL.
function fixture({ pass = null } = {}) {
  let now = Date.now();
  let tx = Promise.resolve();
  let role = "ADMIN";
  const settings = new Map();
  const timers = new Set();
  const upstream = [];
  const usage = [];
  const audits = [];
  const billing = [];
  const general = [];
  const db = {
    $transaction: fn => tx = tx.then(() => fn(db)),
    $queryRaw: (_, key) => settings.has(key) ? [{ value: settings.get(key) }] : [],
    order: { findFirst: () => ({ userId: "user", packageId: "demo", apiKey: { userId: "user" } }) },
    apiKey: { findFirst: ({ where }) => where.id === "key" ? { id: "key" } : null, update: ({ data }) => usage.push(data.tokenUsed.increment) },
    auditLog: { create: ({ data }) => audits.push(data.action) },
    setting: {
      findUnique: () => ({ value: "2" }),
      findMany: ({ where }) => pass?.limit ? where.key.in.map(key => ({ key, value: pass.limit })) : [],
      upsert: ({ where, create }) => ({ value: settings.get(where.key) ?? create.value }),
      update: ({ where, data }) => settings.set(where.key, data.value),
      delete: ({ where }) => settings.delete(where.key),
    },
  };
  function timer(fn, ms, repeat = false) {
    const handle = { fn, ms, repeat, at: now + ms, unref() {}, refresh() { this.at = now + ms; } };
    timers.add(handle);
    return handle;
  }
  async function advance(ms) {
    const end = now + ms;
    while (timers.size) {
      const next = [...timers].sort((a, b) => a.at - b.at)[0];
      if (next.at > end) break;
      now = next.at;
      if (next.repeat) next.refresh();
      else timers.delete(next);
      await next.fn();
      await flush();
    }
    now = end;
    await flush();
  }
  const mock = {
    "node:crypto": crypto,
    "./prisma": { prisma: db },
    "@/app/lib/prisma": { prisma: db },
    "@/app/lib/auth": { auth: () => ({ user: { id: "admin", role } }) },
    "@/app/lib/rate-limit": {
      checkKeyAndUserRateLimit: () => ({ allowed: true }),
      checkRateLimit: () => ({ allowed: true }),
    },
    "@/app/lib/proxy-utils": {
      authenticateRequest: () => ({
        id: "key", userId: "user", user: {}, billingMode: pass ? "TOKEN_PACKAGE" : "UNLIMITED",
        expiresAt: new Date(now + 86400000), allowedModels: ["demo"],
      }),
      estimatePromptTokens: () => 10, getClientIp: () => null, computeSessionHash: () => "demo",
      normalizeReasoningEffort: () => null, dedupeReasoningFields: () => 0,
      repairToolCallArguments: () => 0, reconcileToolMessages: () => ({}),
      normalizeUserMessageContent: () => 0, normalizeToolChoice: () => null,
      stripUnsupportedFields: () => [], sanitizeStreamErrorLine: line => line,
      withNonStreamKeepAlive: work => work,
    },
    "@/app/lib/package-models": { resolvePackageModel: () => ({ modelId: "demo", enabled: true, supportsStreaming: true }) },
    "@/app/lib/backup-routing": { resolveBackupUpstreams: () => [{ url: "https://mock.invalid", upstreamModelId: "demo" }] },
    "@/app/lib/safety-identifier": { applySafetyIdentifier: () => false },
    "@/app/lib/dsml-tool-calls": { requestHasTools: () => false },
    "@/app/lib/api-request-log": { createApiRequestLog: async ({ statusCode }) => { billing.push("log:" + statusCode); } },
    "@/app/lib/payg": { reportedCacheTokens: () => undefined },
    "@/app/lib/user-concurrency": { acquireUserConcurrencySlot: () => { general.push("user"); return { ok: true }; } },
    "@/app/lib/package-billing": {
      reservePackageTokens: () => ({ ok: true, id: "r", reservedTokens: 1 }),
      releasePackageTokens: () => { billing.push("release"); return true; },
      settlePackageTokens: ({ inputTokens, outputTokens }) => {
        billing.push("settle:" + (inputTokens + outputTokens));
        return { ok: true, usage: {} };
      },
    },
  };
  function load(path) {
    const source = readFileSync(new URL("../app/" + path + ".ts", import.meta.url), "utf8");
    const code = ts.transpileModule(source, {
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
    }).outputText;
    const exp = {};
    const globals = {
      require: name => mock[name] ?? {}, exports: exp, process: { env: pass ? { PACKAGE_UPSTREAM_API_KEY: "mock" } : {} }, console: { ...console, log() {}, warn() {}, error() {} },
      Date: class extends Date { static now() { return now; } },
      setInterval: (fn, ms) => timer(fn, ms, true), setTimeout: timer,
      clearTimeout: t => timers.delete(t), clearInterval: t => timers.delete(t),
      fetch: async (_, { signal, body }) => {
        if (!JSON.parse(body).stream) {
          return new Promise((_, reject) => {
            signal.addEventListener("abort", () => reject(signal.reason), { once: true });
          });
        }
        return new Response(new ReadableStream({
          start(controller) {
            upstream.push({
              signal, send: text => controller.enqueue(new TextEncoder().encode(text)),
              end: () => controller.close(),
            });
          },
        }));
      },
    };
    new Function(...Object.keys(globals), code)(...Object.values(globals));
    return exp;
  }
  mock["./unlimited"] = mock["@/app/lib/unlimited"] = load("lib/unlimited");
  mock["./plan-settings"] = load("lib/plan-settings");
  mock["@/app/lib/live-metrics"] = load("lib/live-metrics");
  mock["@/app/lib/api-key-policy"] = load("lib/api-key-policy");
  const slots = mock["@/app/lib/plan-concurrency"] = load("lib/plan-concurrency");
  const chat = load("v1/package/chat/completions/route").POST;
  const reset = load("api/admin/unlimited/[orderId]/reset/route").POST;
  const resetPass = load("api/admin/token-pass/[keyId]/reset/route").POST;
  const post = (data, signal) => new Request("https://mock.invalid", { method: "POST", body: JSON.stringify(data), signal });
  return {
    advance, upstream, usage, audits, billing, general, timers, settings,
    run: (signal, stream = true) => chat(post({ model: "demo", stream }, signal)),
    passActivity: () => slots.planActivity(settings.get("pass:live:key") ?? "{}"),
    resetPass(snapshot, keyId = "key", actor = "ADMIN") {
      role = actor;
      return resetPass(post({ snapshot }), { params: Promise.resolve({ keyId }) });
    },
    activity: () => slots.planActivity(settings.get("plan:live:user:demo") ?? "{}"),
    reset(snapshot, actor = "ADMIN") {
      role = actor;
      return reset(post({ snapshot }), { params: Promise.resolve({ orderId: "order" }) });
    },
  };
}

test("dua stream aktif menolak request ketiga, [DONE] tanpa EOF melepas slot dan mencatat total sekali", async () => {
  const f = fixture();
  const a = await f.run(), b = await f.run();
  const full = await f.run();
  assert.equal(full.status, 429);
  assert.equal((await full.json()).error.code, "concurrency_limit_exceeded");
  f.upstream[0].send('data: {"usage":{"total_tokens":45}}\r\n\r\ndata: [DO');
  f.upstream[0].send('NE]\r\n\r\ndata: {"usage":{"total_tokens":90}}\n\n');
  await flush();
  assert.equal(f.activity().count, 1);
  assert.equal((await a.text()).match(/\[DONE\]/g).length, 1);
  assert.deepEqual(f.usage, [45n]);
  const next = await f.run();
  assert.equal(next.status, 200);
  f.upstream[1].end();
  await b.text();
  await next.body.cancel();
  await flush();
  assert.equal(f.timers.size, 0);
  assert.equal(f.settings.size, 0);
});

test("abort klien melepas slot meski body belum dibaca", async () => {
  const f = fixture(), client = new AbortController();
  const r = await f.run(client.signal);
  client.abort();
  await flush();
  assert(f.upstream[0].signal.aborted);
  assert.equal(f.timers.size, 0);
  assert.equal(f.settings.size, 0);
  await r.body.cancel();
});

test("data model memperpanjang stream, komentar SSE tidak mencegah timeout", async () => {
  const f = fixture();
  const r = await f.run();
  const result = r.text();
  for (let i = 0; i < 3; i++) {
    await f.advance(90000);
    f.upstream[0].send('data: {"choices":[{"delta":{"content":"ok"}}]}\n\n');
    await flush();
    assert.equal(f.activity().count, 1);
  }
  await f.advance(90000);
  f.upstream[0].send(': keep-alive\n\n');
  f.upstream[0].send('data: {"choices":[{"delta":{"content":""}}],"usage":{}}\n\n');
  await flush();
  await f.advance(30001);
  assert.equal(f.settings.size, 0);
  assert.equal(f.timers.size, 0);
  assert.match(await result, /upstream_timeout/);
});

test("request non-stream tanpa respons dibatalkan setelah lima menit", async () => {
  const f = fixture();
  const work = f.run(undefined, false);
  await flush();
  await f.advance(299000);
  assert.equal(f.activity().count, 1);
  await f.advance(1001);
  assert.equal(f.settings.size, 0);
  const response = await work;
  assert.equal(response.status, 504);
  assert.equal((await response.json()).error.code, "upstream_timeout");
  assert.equal(f.timers.size, 0);
});

test("reset menolak snapshot lama dan hanya menghentikan request yang dikonfirmasi", async () => {
  const f = fixture();
  const old = await f.run();
  const stale = f.activity().snapshot;
  await old.body.cancel();
  const live = await f.run();
  const snapshot = f.activity().snapshot;
  assert.equal((await f.reset(snapshot, "USER")).status, 403);
  assert.equal((await f.reset(stale)).status, 409);
  await f.advance(40000);
  assert.equal((await f.reset(snapshot)).status, 200);
  assert.equal((await f.reset(snapshot)).status, 409);
  assert.deepEqual(f.audits, ["unlimited.resetConcurrency"]);
  const fresh = await f.run();
  await f.advance(40000);
  assert.match(await live.text(), /stream_interrupted/);
  assert(!f.upstream[2].signal.aborted);
  assert.equal(f.activity().count, 1);
  await fresh.body.cancel();
});

test("Token Pass memakai batas sendiri per kunci, tidak memakai batas umum, dan memotong kuota sesuai pemakaian", async () => {
  const f = fixture({ pass: { limit: "2" } });
  const a = await f.run(), b = await f.run(), full = await f.run();
  assert.equal(full.status, 429);
  assert.match((await full.json()).error.message, /Maksimal 2 .*Token Pass/);
  assert.deepEqual([...f.settings.keys()], ["pass:live:key"]);
  assert.deepEqual(f.general, []);
  f.upstream[0].send('data: {"choices":[{"delta":{"content":"ok"}}]}\n\ndata: {"usage":{"prompt_tokens":30,"completion_tokens":15}}\n\ndata: [DONE]\n\n');
  assert.equal((await a.text()).match(/\[DONE\]/g).length, 1);
  assert.deepEqual(f.billing, ["settle:45"]);
  assert.deepEqual(f.usage, []);
  const next = await f.run();
  assert.equal(next.status, 200);
  await next.body.cancel();
  await b.body.cancel();
  await flush();
  assert.equal(f.settings.size, 0);
  assert.equal(f.timers.size, 0);
});

test("stream Token Pass yang terus menjawab tidak diputus, yang macet sebelum menjawab tidak memotong kuota", async () => {
  const f = fixture({ pass: { limit: "1" } });
  const r = await f.run(), result = r.text();
  for (let i = 0; i < 3; i++) {
    await f.advance(90000);
    f.upstream[0].send('data: {"choices":[{"delta":{"content":"ok"}}]}\n\n');
    await flush();
  }
  f.upstream[0].send('data: {"usage":{"prompt_tokens":5,"completion_tokens":5}}\n\ndata: [DONE]\n\n');
  assert.doesNotMatch(await result, /upstream_timeout/);
  assert.deepEqual(f.billing, ["settle:10"]);

  const stuck = (await f.run()).text();
  await flush();
  await f.advance(120001);
  assert.match(await stuck, /upstream_timeout/);
  assert.deepEqual(f.billing, ["settle:10", "release"]);
  assert.equal(f.settings.size, 0);
});

test("timeout non-stream Token Pass mengembalikan kuota yang dipesan", async () => {
  const f = fixture({ pass: { limit: "1" } });
  const work = f.run(undefined, false);
  await flush();
  await f.advance(300001);
  assert.equal((await work).status, 504);
  assert.deepEqual(f.billing, ["release", "log:504"]);
  assert.equal(f.settings.size, 0);
});

test("paket token biasa tetap memakai batas umum per akun tanpa slot di database", async () => {
  const f = fixture({ pass: {} });
  const r = await f.run();
  assert.equal(r.status, 200);
  assert.deepEqual(f.general, ["user"]);
  assert.equal(f.settings.size, 0);
  assert.equal(f.timers.size, 0);
  f.upstream[0].send('data: {"usage":{"prompt_tokens":4,"completion_tokens":3}}\n\ndata: [DONE]\n\n');
  f.upstream[0].end();
  await r.text();
  assert.deepEqual(f.billing, ["settle:7"]);
});

test("admin mereset request Token Pass yang macet, slot langsung bisa dipakai lagi", async () => {
  const f = fixture({ pass: { limit: "1" } });
  const stuck = await f.run();
  assert.equal((await f.run()).status, 429);
  const { snapshot } = f.passActivity();
  assert.equal((await f.resetPass(snapshot, "key", "USER")).status, 403);
  assert.equal((await f.resetPass(snapshot, "lain")).status, 404);
  assert.equal((await f.resetPass("0".repeat(64))).status, 409);
  assert.equal((await f.resetPass("bukan-hash")).status, 400);
  assert.deepEqual(f.audits, []);
  assert.equal((await f.resetPass(snapshot)).status, 200);
  assert.deepEqual(f.audits, ["tokenPass.resetConcurrency"]);
  const fresh = await f.run();
  assert.equal(fresh.status, 200);
  await f.advance(40000);
  assert.match(await stuck.text(), /stream_interrupted/);
  assert.deepEqual(f.billing, ["release"]);
  assert.equal(f.passActivity().count, 1);
  await fresh.body.cancel();
});
