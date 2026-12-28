import { test } from "node:test";
import assert from "node:assert/strict";
import { detectHarness } from "../app/lib/harness.ts";

test("coding agent dikenali walau User-Agent juga membawa nama SDK", () => {
  for (const [ua, name] of [
    ["opencode/1.2.3 ai-sdk/openai-compatible/1.0.19 runtime/bun/1.3.0", "OpenCode"],
    ["claude-cli/2.0.67 (external, cli)", "Claude Code"],
    ["codex_cli_rs/0.87.0 (Mac OS 26.2.0; arm64) ghostty/1.3.0", "Codex"],
    ["Zed/0.219.4+stable.119 (macos; aarch64)", "Zed"],
    ["GitHubCopilotChat/0.37.2026011603", "GitHub Copilot"],
    ["factory-cli/0.174.0", "Factory Droid"],
    ["kilo-code/5.1.0 (darwin 25.2.0; arm64) node/22.21.1", "Kilo Code"],
    ["Mozilla/5.0 (Windows NT 10.0) Cursor/2.1.0 Chrome/138 Electron/37", "Cursor"],
  ]) assert.deepEqual(detectHarness(ua), { name, known: true }, ua);
});

test("SDK, script, dan browser tidak dianggap harness", () => {
  for (const [ua, name] of [
    ["ai-sdk/openai-compatible/1.0.19", "Vercel AI SDK"],
    ["OpenAI/Python 2.8.0", "OpenAI SDK Python"],
    ["OpenAI/JS 6.9.0", "OpenAI SDK JS"],
    ["Fn/JS 6.9.0", "SDK JS"],
    ["python-requests/2.32.3", "Script Python"],
    ["curl/8.5.0", "curl"],
    ["Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/138.0 Safari/537.36", "Browser"],
  ]) assert.deepEqual(detectHarness(ua), { name, known: false }, ua);
});

test("yang belum ada di daftar tampil dengan nama aslinya, kosong diberi keterangan", () => {
  assert.deepEqual(detectHarness("hermes-agent/0.4 (linux)"), { name: "hermes-agent", known: false });
  assert.equal(detectHarness("x".repeat(500)).name.length, 28);
  assert.equal(detectHarness("/aneh").name, "Tidak dikenal");
  for (const empty of [null, undefined, "", "  "]) assert.equal(detectHarness(empty).name, "Tidak dikirim");
});
