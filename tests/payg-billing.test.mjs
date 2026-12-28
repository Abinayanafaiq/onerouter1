import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as crypto from "node:crypto";
import ts from "typescript";
import { Prisma } from "@prisma/client";
import { applyOutputCap, billableUsage, estimateRequestTokens, outputLength, planReservation } from "../app/lib/usage-estimate.ts";

const PRICE = { inputPricePerMillion: 8000, cachedInputPricePerMillion: 5500, outputPricePerMillion: 28000 };
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Jalankan handler PAYG asli dengan dompet dan penyedia tiruan, tanpa jaringan.
function fixture({ balance, chunks = 40, usage, rejectStreamOptions = false, errorChunk = false }) {
  const wallet = { id: "w", userId: "u", balance };
  const logs = [];
  const seen = { bodies: [], sent: 0 };
  const tx = {
    wallet: {
      findUnique: async () => ({ ...wallet }),
      upsert: async () => ({ ...wallet }),
      update: async ({ data }) => { wallet.balance += Number(data.balance.increment ?? 0) - Number(data.balance.decrement ?? 0); return { ...wallet }; },
      updateMany: async ({ where, data }) => {
        if (wallet.balance < Number(where.balance.gte)) return { count: 0 };
        wallet.balance -= Number(data.balance.decrement);
        return { count: 1 };
      },
    },
    walletTransaction: { create: async () => ({}) },
    usageLog: { create: async ({ data }) => logs.push(data) },
    apiRequestLog: { create: async () => ({}) },
    $executeRaw: async (_sql, extra) => { wallet.balance = Math.max(0, wallet.balance - Number(extra)); return 1; },
  };
  const prisma = { ...tx, $transaction: (fn) => fn(tx) };
  const model = { id: "m", modelId: "demo", masterId: "demo", provider: "x", enabled: true, maintenanceMode: false, ...PRICE };
  const mock = {
    crypto, "@prisma/client": { Prisma }, "./prisma": { prisma }, "@/app/lib/prisma": { prisma },
    "./constants": { idrToToks: (n) => n }, "./models": { resolveModel: async () => model },
    "@/app/lib/user-concurrency": { acquireUserConcurrencySlot: async () => ({ ok: true }) },
    "@/app/lib/rate-limit": { checkKeyAndUserRateLimit: () => ({ allowed: true }) },
    "@/app/lib/constants": { MASTER_API_URL: "https://mock.invalid", MASTER_API_KEY: "k" },
    "@/app/lib/backup-routing": { resolveBackupUpstreams: async () => [], isBackupFailoverStatus: () => false },
    "@/app/lib/safety-identifier": { applySafetyIdentifier: async () => false },
    "@/app/lib/failover-log": { logFailover() {} },
    "@/app/lib/master-api-keys": { countEnabledMasterKeys: async () => 0 },
  };
  const encode = (value) => new TextEncoder().encode(`data: ${typeof value === "string" ? value : JSON.stringify(value)}\n\n`);
  const upstream = async (_url, { body }) => {
    const parsed = JSON.parse(body);
    seen.bodies.push(parsed);
    if (rejectStreamOptions && Object.keys(parsed.stream_options ?? {}).some((key) => key !== "include_usage")) {
      return new Response('{"error":{"message":"stream_options.x: Extra inputs are not permitted"}}', { status: 400 });
    }
    let stopped = false;
    return new Response(new ReadableStream({
      async start(controller) {
        for (let i = 0; i < chunks && !stopped; i++) {
          await wait(1);
          if (stopped) return;
          seen.sent++;
          controller.enqueue(encode({ choices: [{ delta: { content: "abcd" } }] }));
        }
        if (stopped) return;
        if (errorChunk) controller.enqueue(encode({ error: { message: "rusak" } }));
        else if (parsed.stream_options?.include_usage) controller.enqueue(encode({ choices: [], usage }));
        controller.enqueue(encode("[DONE]"));
        controller.close();
      },
      cancel() { stopped = true; },
    }));
  };
  const load = (path) => {
    const code = ts.transpileModule(readFileSync(new URL(`../app/${path}.ts`, import.meta.url), "utf8"), {
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
    }).outputText;
    const exp = {};
    const quiet = { log() {}, warn() {}, error() {} };
    new Function("require", "exports", "process", "console", "fetch", code)((name) => mock[name] ?? {}, exp, { env: {} }, quiet, upstream);
    return exp;
  };
  for (const name of ["payg", "usage-estimate", "live-metrics", "api-request-log", "dsml-tool-calls", "wallet", "proxy-utils"]) {
    mock[`./${name}`] = mock[`@/app/lib/${name}`] = load(`lib/${name}`);
  }
  mock["@/app/lib/proxy-utils"].authenticateRequest = async () => ({ id: "k", userId: "u", billingMode: "PAYG", allowedModels: [], user: {} });
  const { POST } = load("v1/chat/completions/route");

  async function run(body, { stopAfter = Infinity } = {}) {
    const response = await POST(new Request("https://mock.invalid", {
      method: "POST", headers: { authorization: "Bearer k" }, body: JSON.stringify({ model: "demo", stream: true, ...body }),
    }));
    const reader = response.body.getReader();
    let received = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      received += (new TextDecoder().decode(value).match(/abcd/g) ?? []).length;
      if (received >= stopAfter) { await reader.cancel(); break; }
    }
    await wait(80);
    return { status: response.status, received };
  }
  return { run, wallet, logs, seen };
}

const text = (tokens) => [{ role: "user", content: "a".repeat(tokens * 4) }];
const cost = (input, output) => (input * PRICE.inputPricePerMillion + output * PRICE.outputPricePerMillion) / 1e6;

test("stream yang selesai ditagih persis sesuai angka penyedia", async () => {
  const f = fixture({ balance: 50_000, usage: { prompt_tokens: 50_000, completion_tokens: 4000 } });
  await f.run({ messages: text(50_000) });
  assert.equal(f.logs[0].inputTokens, 50_000);
  assert.ok(Math.abs(50_000 - f.wallet.balance - cost(50_000, 4000)) < 0.01);
});

test("client yang memutus stream tetap ditagih, dengan atau tanpa tools, dan penyedia dihentikan", async () => {
  for (const tools of [undefined, [{ type: "function", function: { name: "x", parameters: {} } }]]) {
    const f = fixture({ balance: 50_000, chunks: 400, usage: { prompt_tokens: 50_000, completion_tokens: 400 } });
    const { received } = await f.run({ messages: text(50_000), tools }, { stopAfter: 30 });
    assert.equal(f.logs.length, 1);
    assert.ok(f.logs[0].inputTokens >= 50_000 && f.logs[0].inputTokens < 50_100, `input ${f.logs[0].inputTokens}`);
    assert.ok(f.logs[0].outputTokens >= received && f.logs[0].outputTokens <= f.seen.sent, `output ${f.logs[0].outputTokens}`);
    assert.ok(f.seen.sent < 200, "penyedia tidak dihentikan");
    assert.ok(Math.abs(50_000 - f.wallet.balance - cost(f.logs[0].inputTokens, f.logs[0].outputTokens)) < 0.01);
  }
});

test("stream_options dari client tidak bisa menghilangkan hitungan token", async () => {
  const f = fixture({ balance: 50_000, rejectStreamOptions: true, usage: { prompt_tokens: 1000, completion_tokens: 40 } });
  await f.run({ messages: text(1000), stream_options: { x: 1, include_usage: false } });
  assert.deepEqual(f.seen.bodies.map((body) => body.stream_options), [{ include_usage: true }]);
  assert.equal(f.logs[0].inputTokens, 1000);
});

test("gangguan penyedia tidak ditagih", async () => {
  const f = fixture({ balance: 50_000, errorChunk: true, usage: {} });
  await f.run({ messages: text(1000) });
  assert.ok(Math.abs(f.wallet.balance - 50_000) < 0.01);
});

test("input yang ditaruh di tools ikut dihitung sebelum request diteruskan", async () => {
  const f = fixture({ balance: 500, usage: { prompt_tokens: 200_000, completion_tokens: 40 } });
  const { status } = await f.run({ messages: text(1), tools: [{ type: "function", function: { name: "x", description: "b".repeat(800_000) } }] });
  assert.equal(status, 402);
  assert.equal(f.seen.bodies.length, 0);
  assert.equal(f.wallet.balance, 500);
});

test("biaya di atas perkiraan memotong saldo sampai nol, tidak pernah minus", async () => {
  const f = fixture({ balance: 500, usage: { prompt_tokens: 200_000, completion_tokens: 4000 } });
  await f.run({ messages: text(100) });
  assert.equal(f.wallet.balance, 0);
});

test("perkiraan input mencakup tools dan argumen, gambar tidak dihitung sebagai teks", () => {
  assert.equal(estimateRequestTokens({ messages: [] }), 0);
  assert.ok(estimateRequestTokens({ messages: [{ tool_calls: [{ function: { arguments: "a".repeat(4000) } }] }] }) >= 1000);
  assert.ok(estimateRequestTokens({ messages: [], tools: [{ url: "a".repeat(4000) }] }) >= 1000);
  const image = { role: "user", content: [{ type: "image_url", image_url: { url: "data:image/png;base64," + "a".repeat(4_000_000) } }] };
  assert.ok(estimateRequestTokens({ messages: [image] }) < 1100);
  let deep = "x";
  for (let i = 0; i < 200_000; i++) deep = [deep];
  assert.equal(estimateRequestTokens({ messages: deep }), 1);
});

test("output yang dihitung: teks, reasoning, dan argumen tool", () => {
  assert.equal(outputLength([{ delta: { content: "ab", reasoning_content: "cde" } }]), 5);
  assert.equal(outputLength([{ delta: { reasoning_content: "abc", reasoning: "abc" } }]), 3);
  assert.equal(outputLength([{ message: { tool_calls: [{ function: { name: "ab", arguments: "{}" } }] } }]), 4);
  assert.equal(outputLength([null, { delta: null }, {}]), 0);
  assert.equal(outputLength(undefined), 0);
});

test("angka penyedia selalu didahulukan daripada perkiraan", () => {
  const base = { requestTokens: 900, outputLength: 400 };
  const full = { prompt_tokens: 10, completion_tokens: 5, prompt_tokens_details: { cached_tokens: 8 } };
  assert.deepEqual(billableUsage({ ...base, usage: full, cancelled: true }), { inputTokens: 10, cachedInputTokens: 8, outputTokens: 5, estimated: false });
  assert.deepEqual(billableUsage({ ...base, usage: {} }), { inputTokens: 900, cachedInputTokens: undefined, outputTokens: 100, estimated: true });
  assert.equal(billableUsage({ ...base, usage: {}, failed: true }).inputTokens, 0);
  assert.equal(billableUsage({ requestTokens: 900, outputLength: 0, usage: {} }).inputTokens, 0);
  assert.equal(billableUsage({ requestTokens: 900, outputLength: 0, usage: {}, cancelled: true }).inputTokens, 900);
});

test("batas output hanya dipasang kalau saldo tidak cukup untuk jawaban panjang", () => {
  const plan = (body, balance, outputPricePerMillion = 240_000) =>
    planReservation({ body, balance, requestTokens: 0, inputPricePerMillion: 8000, outputPricePerMillion });
  assert.equal(plan({}, 100_000).outputCap, null);
  assert.equal(plan({}, 500, 200).outputCap, null);
  assert.equal(plan({}, 480).outputCap, 2000);
  assert.equal(plan({}, 480).cost, 480);
  assert.equal(plan({ n: 2 }, 480).outputCap, 1000);
  assert.equal(plan({ max_tokens: 1000 }, 480).outputCap, null);
  assert.equal(plan({ max_tokens: 100_000 }, 4800).outputCap, 20_000);
  assert.equal(plan({ max_tokens: 1, max_completion_tokens: 100_000 }, 4800).outputCap, 20_000);
  assert.equal(plan({}, 500, 0).outputCap, null);

  const body = { max_tokens: 1, max_completion_tokens: "100000" };
  applyOutputCap(body, 50);
  assert.deepEqual(body, { max_tokens: 1, max_completion_tokens: 50 });
  const empty = {};
  applyOutputCap(empty, 50);
  assert.deepEqual(empty, { max_tokens: 50 });
});
