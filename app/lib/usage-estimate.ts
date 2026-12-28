import type { UpstreamUsage } from "./payg";

const CHARS_PER_TOKEN = 4;
/** Perkiraan token untuk satu gambar atau berkas; isi base64-nya tidak dihitung sebagai teks. */
const BLOB_TOKENS = 1000;
const BLOB_KEYS = new Set(["url", "image_url", "data", "file_data"]);

const MIN_OUTPUT_TOKENS = 256;
/** Dipakai kalau client tidak menyebut max_tokens. */
const DEFAULT_OUTPUT_TOKENS = 4096;
const MAX_RESERVED_OUTPUT_TOKENS = 8192;
/** Di atas ini batas output tidak dipasang sendiri: sebagian model menolak max_tokens yang terlalu besar. */
const MAX_INJECTED_OUTPUT_TOKENS = 32_768;
const OUTPUT_FIELDS = ["max_tokens", "max_completion_tokens"] as const;

/**
 * Perkiraan token input dari SELURUH isi request: pesan, argumen dan hasil
 * tool, serta definisi tool. Tidak rekursif supaya JSON yang sangat dalam
 * tidak menghabiskan stack.
 */
export function estimateRequestTokens(body: Record<string, unknown>): number {
  let chars = 0;
  let blobs = 0;
  const stack: Array<{ key: string; value: unknown; inMessages: boolean }> = [
    { key: "", value: body.messages, inMessages: true },
    { key: "", value: body.tools, inMessages: false },
    { key: "", value: body.functions, inMessages: false },
    { key: "", value: body.response_format, inMessages: false },
  ];
  for (let item = stack.pop(); item; item = stack.pop()) {
    const { key, value, inMessages } = item;
    if (typeof value === "string") {
      if (inMessages && BLOB_KEYS.has(key)) blobs++;
      else chars += value.length;
    } else if (Array.isArray(value)) {
      for (const child of value) stack.push({ key, value: child, inMessages });
    } else if (value && typeof value === "object") {
      for (const [childKey, child] of Object.entries(value)) {
        chars += childKey.length;
        stack.push({ key: childKey, value: child, inMessages });
      }
    }
  }
  return Math.ceil(chars / CHARS_PER_TOKEN) + blobs * BLOB_TOKENS;
}

/** Panjang teks yang dihasilkan model di `choices` (potongan stream maupun jawaban utuh). */
export function outputLength(choices: unknown): number {
  if (!Array.isArray(choices)) return 0;
  const length = (value: unknown) => (typeof value === "string" ? value.length : 0);
  let total = 0;
  for (const choice of choices) {
    const part = choice?.delta ?? choice?.message;
    total += length(choice?.text) + length(part?.content) + length(part?.reasoning_content || part?.reasoning);
    if (!Array.isArray(part?.tool_calls)) continue;
    for (const call of part.tool_calls) total += length(call?.function?.name) + length(call?.function?.arguments);
  }
  return total;
}

/**
 * Token yang ditagih. Angka dari penyedia selalu didahulukan. Penyedia baru
 * mengirimnya di akhir stream, jadi kalau client memutus lebih dulu (atau
 * angkanya tidak pernah dikirim) dipakai perkiraan dari input dan output yang
 * sudah keluar. Gangguan di sisi penyedia tidak ditagih.
 */
export function billableUsage(params: {
  usage: UpstreamUsage;
  requestTokens: number;
  outputLength: number;
  cancelled?: boolean;
  failed?: boolean;
}): { inputTokens: number; cachedInputTokens?: number; outputTokens: number; estimated: boolean } {
  const { usage, cancelled = false, failed = false } = params;
  const input = usage.prompt_tokens ?? 0;
  const output = usage.completion_tokens ?? 0;
  const reported = {
    inputTokens: input,
    cachedInputTokens: usage.prompt_tokens_details?.cached_tokens,
    outputTokens: output,
    estimated: false,
  };
  if (failed || (input > 0 && output > 0)) return reported;
  if (!cancelled && (input + output > 0 || params.outputLength === 0)) return reported;
  return {
    inputTokens: input || params.requestTokens,
    cachedInputTokens: reported.cachedInputTokens,
    outputTokens: output || Math.ceil(params.outputLength / CHARS_PER_TOKEN),
    estimated: true,
  };
}

/**
 * Berapa saldo yang ditahan untuk satu request, dan batas output yang harus
 * dipasang supaya biayanya tidak melebihi saldo. `outputCap` null = biarkan
 * seperti permintaan client.
 */
export function planReservation(params: {
  body: Record<string, unknown>;
  balance: number;
  requestTokens: number;
  inputPricePerMillion: number;
  outputPricePerMillion: number;
}): { cost: number; outputCap: number | null } {
  const { body, balance, requestTokens, inputPricePerMillion, outputPricePerMillion } = params;
  const requested = Math.max(0, ...OUTPUT_FIELDS.map((field) => Number(body[field]) || 0));
  const copies = Number.isInteger(body.n) ? Math.max(1, body.n as number) : 1;
  const inputCost = (requestTokens / 1_000_000) * inputPricePerMillion;
  const outputCost = (tokens: number) => ((tokens * copies) / 1_000_000) * outputPricePerMillion;
  const affordable = outputPricePerMillion > 0
    ? Math.max(0, Math.floor(((balance - inputCost) / outputPricePerMillion) * 1_000_000 / copies))
    : Infinity;

  const wanted = Math.min(Math.max(requested || DEFAULT_OUTPUT_TOKENS, MIN_OUTPUT_TOKENS), MAX_RESERVED_OUTPUT_TOKENS);
  // Tanpa max_tokens, saldo pas-pasan tetap dilayani dengan jawaban lebih pendek.
  const reserved = requested ? wanted : Math.max(MIN_OUTPUT_TOKENS, Math.min(wanted, affordable));
  const limit = requested || MAX_INJECTED_OUTPUT_TOKENS;
  return {
    cost: inputCost + outputCost(reserved),
    outputCap: affordable < limit ? Math.max(1, affordable) : null,
  };
}

/** Pasang batas output di body, in place. */
export function applyOutputCap(body: Record<string, unknown>, cap: number): void {
  const present = OUTPUT_FIELDS.filter((field) => body[field] != null);
  for (const field of present.length ? present : (["max_tokens"] as const)) {
    body[field] = Math.min(Number(body[field]) || cap, cap);
  }
}
