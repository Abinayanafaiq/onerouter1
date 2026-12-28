export type Harness = {
  name: string;
  /** true = coding agent/editor yang dikenal; false = SDK, script, browser, atau tidak dikenal. */
  known: boolean;
};

// Urutan penting: nama yang spesifik dicek dulu, karena User-Agent sering juga
// membawa nama SDK atau "Mozilla" di belakangnya.
const HARNESSES: Array<[RegExp, string]> = [
  [/\bkilo(?:-?code)?\//i, "Kilo Code"],
  [/\broo-?code\//i, "Roo Code"],
  [/\bcline\//i, "Cline"],
  [/\bopencode\//i, "OpenCode"],
  [/\bclaude-(?:cli|code)\//i, "Claude Code"],
  [/\bcodex[\w -]*\//i, "Codex"],
  [/\bGitHubCopilot\w*\//i, "GitHub Copilot"],
  [/\bcursor\//i, "Cursor"],
  [/\bzed\//i, "Zed"],
  [/\baider\b/i, "Aider"],
  [/\bfactory-cli\b/i, "Factory Droid"],
  [/\b9router\b/i, "9router"],
];

const GENERIC: Array<[RegExp, string]> = [
  [/\bai-sdk\//i, "Vercel AI SDK"],
  [/\bOpenAI\/Python\b/i, "OpenAI SDK Python"],
  [/\bOpenAI\/JS\b/i, "OpenAI SDK JS"],
  // Nama SDK yang ikut diperpendek bundler, mis. "Fn/JS 6.9.0" dari Cline.
  [/^\w{1,3}\/JS\b/, "SDK JS"],
  [/^(?:python|aiohttp|httpx)\b/i, "Script Python"],
  [/^(?:node|undici|axios|bun)\b/i, "Script Node.js"],
  [/^curl\//i, "curl"],
  [/^PostmanRuntime\//i, "Postman"],
  [/^Mozilla\//i, "Browser"],
];

/**
 * Tebak aplikasi client dari User-Agent. Header ini diisi client sendiri dan
 * bisa dipalsukan: cukup untuk statistik, jangan dipakai untuk memblokir.
 */
export function detectHarness(userAgent: string | null | undefined): Harness {
  const ua = userAgent?.trim() ?? "";
  if (!ua) return { name: "Tidak dikirim", known: false };
  const match = (list: Array<[RegExp, string]>) => list.find(([pattern]) => pattern.test(ua))?.[1];
  const harness = match(HARNESSES);
  if (harness) return { name: harness, known: true };
  // Belum ada di daftar: tampilkan nama yang dikirim client apa adanya.
  return { name: match(GENERIC) ?? (ua.split(/[/\s(]/, 1)[0].slice(0, 28) || "Tidak dikenal"), known: false };
}
