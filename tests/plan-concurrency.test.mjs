import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as crypto from "node:crypto";
import ts from "typescript";

const flush = () => new Promise(resolve => setImmediate(resolve));

// Jalankan handler asli tanpa Next.js, kredensial, atau akses jaringan.
// Simulasikan waktu dan antrean transaksi satu baris seperti di PostgreSQL.
function fixture() {
  let now = Date.now();
  let tx = Promise.resolve();
  let role = "ADMIN";
  const settings = new Map();
  const timers = new Set();
  const upstream = [];
  const usage = [];
  const audits = [];
  const db = {
    $transaction: fn => tx = tx.then(() => fn(db)),
    $queryRaw: (_, key) => settings.has(key) ? [{ value: settings.get(key) }] : [],
    order: { findFirst: () => ({ userId: "user", packageId: "demo", apiKey: { userId: "user" } }) },
    apiKey: { update: ({ data }) => usage.push(data.tokenUsed.increment) },
    auditLog: { create: ({ data }) => audits.push(data.action) },
    setting: {
      findUnique: () => ({ value: "2" }),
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
        id: "key", userId: "user", user: {}, billingMode: "UNLIMITED",
        expiresAt: new Date(now + 86400000), allowedModels: ["demo"],
      }),
      getClientIp: () => null, computeSessionHash: () => "demo",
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
  };
  function load(path) {
    const source = readFileSync(new URL("../app/" + path + ".ts", import.meta.url), "utf8");
    const code = ts.transpileModule(source, {
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
    }).outputText;
    const exp = {};
    const globals = {
      require: name => mock[name] ?? {}, exports: exp, process: { env: {} },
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
  mock["@/app/lib/live-metrics"] = load("lib/live-metrics");
  mock["@/app/lib/api-key-policy"] = load("lib/api-key-policy");
  const slots = mock["@/app/lib/plan-concurrency"] = load("lib/plan-concurrency");
  const chat = load("v1/package/chat/completions/route").POST;
  const reset = load("api/admin/unlimited/[orderId]/reset/route").POST;
  const post = (data, signal) => new Request("https://mock.invalid", { method: "POST", body: JSON.stringify(data), signal });
  return {
    advance, upstream, usage, audits, timers, settings,
    run: (signal, stream = true) => chat(post({ model: "demo", stream }, signal)),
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
