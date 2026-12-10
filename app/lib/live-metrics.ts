/**
 * Metrik live (in-memory, TANPA database) untuk dashboard admin:
 * - concurrent: request chat completion yang sedang berjalan saat ini
 *   (dihitung sampai body respons selesai dikirim / dibatalkan client).
 * - RPM: jumlah request masuk dalam 60 detik terakhir (sliding window).
 * - TPM: jumlah token (input + output) yang selesai diproses dalam 60 detik
 *   terakhir, dicatat saat settlement billing.
 *
 * State disimpan di globalThis supaya modul route handler dan halaman admin
 * berbagi instance yang sama walau di-bundle terpisah. Nilainya per proses
 * server: kalau aplikasi dijalankan multi-instance, tiap instance punya
 * angkanya sendiri, dan semuanya kembali ke 0 saat server restart.
 */

const WINDOW_SECONDS = 60;

type Ring = { stamps: Float64Array; values: Float64Array };

type LiveState = {
  inFlight: number;
  peakInFlight: number;
  requests: Ring;
  tokens: Ring;
  inputTokens: Ring;
  outputTokens: Ring;
  startedAt: number;
};

function newRing(): Ring {
  return {
    stamps: new Float64Array(WINDOW_SECONDS).fill(-1),
    values: new Float64Array(WINDOW_SECONDS),
  };
}

const globalForLive = globalThis as unknown as { __liveMetrics?: LiveState };

function state(): LiveState {
  if (!globalForLive.__liveMetrics) {
    globalForLive.__liveMetrics = {
      inFlight: 0,
      peakInFlight: 0,
      requests: newRing(),
      tokens: newRing(),
      inputTokens: newRing(),
      outputTokens: newRing(),
      startedAt: Date.now(),
    };
  }
  return globalForLive.__liveMetrics;
}

function ringAdd(ring: Ring, amount: number, now = Date.now()) {
  const sec = Math.floor(now / 1000);
  const i = sec % WINDOW_SECONDS;
  if (ring.stamps[i] !== sec) {
    ring.stamps[i] = sec;
    ring.values[i] = 0;
  }
  ring.values[i] += amount;
}

function ringSum(ring: Ring, now = Date.now()): number {
  const sec = Math.floor(now / 1000);
  let total = 0;
  for (let i = 0; i < WINDOW_SECONDS; i++) {
    const age = sec - ring.stamps[i];
    if (ring.stamps[i] >= 0 && age >= 0 && age < WINDOW_SECONDS) total += ring.values[i];
  }
  return total;
}

/** Catat token yang selesai diproses (dipanggil setelah settlement sukses). */
export function recordLiveTokens(inputTokens: number, outputTokens: number) {
  try {
    const input = Number.isFinite(inputTokens) && inputTokens > 0 ? inputTokens : 0;
    const output = Number.isFinite(outputTokens) && outputTokens > 0 ? outputTokens : 0;
    if (input + output <= 0) return;
    const s = state();
    const now = Date.now();
    ringAdd(s.tokens, input + output, now);
    ringAdd(s.inputTokens, input, now);
    ringAdd(s.outputTokens, output, now);
  } catch {
    // Metrik tidak boleh pernah mengganggu billing.
  }
}

/**
 * Bungkus handler POST chat completion: menaikkan counter concurrent + RPM
 * saat request masuk, dan menurunkan concurrent ketika body respons selesai
 * terkirim, error, atau dibatalkan client (penting untuk respons streaming
 * yang dikembalikan jauh sebelum streamnya selesai).
 */
export type LiveRequestContext = {
  /** Daftarkan cleanup yang dijalankan saat request benar-benar selesai. */
  onDone(fn: () => void): void;
};

export async function trackLiveRequest(
  handler: (live: LiveRequestContext) => Promise<Response>,
): Promise<Response> {
  const s = state();
  s.inFlight++;
  if (s.inFlight > s.peakInFlight) s.peakInFlight = s.inFlight;
  ringAdd(s.requests, 1);

  let released = false;
  const cleanups: Array<() => void> = [];
  const release = () => {
    if (released) return;
    released = true;
    s.inFlight = Math.max(0, s.inFlight - 1);
    for (const fn of cleanups) {
      try {
        fn();
      } catch (e) {
        console.error("[live-metrics] cleanup error:", e);
      }
    }
  };
  const live: LiveRequestContext = {
    onDone(fn) {
      if (released) {
        try {
          fn();
        } catch (e) {
          console.error("[live-metrics] cleanup error:", e);
        }
      } else {
        cleanups.push(fn);
      }
    },
  };

  let response: Response;
  try {
    response = await handler(live);
  } catch (e) {
    release();
    throw e;
  }

  if (!response.body) {
    release();
    return response;
  }

  try {
    const reader = response.body.getReader();
    const wrapped = new ReadableStream<Uint8Array>({
      async pull(controller) {
        try {
          const { done, value } = await reader.read();
          if (done) {
            release();
            controller.close();
            return;
          }
          controller.enqueue(value);
        } catch (err) {
          release();
          controller.error(err);
        }
      },
      async cancel(reason) {
        release();
        try {
          await reader.cancel(reason);
        } catch {
          // abaikan
        }
      },
    });
    return new Response(wrapped, {
      status: response.status,
      statusText: response.statusText,
      headers: response.headers,
    });
  } catch {
    // Kalau pembungkusan gagal, jangan ganggu respons asli.
    release();
    return response;
  }
}

export type LiveMetrics = {
  concurrent: number;
  peakConcurrent: number;
  rpm: number;
  tpm: number;
  tpmInput: number;
  tpmOutput: number;
  windowSeconds: number;
  since: string;
  at: string;
};

export function getLiveMetrics(): LiveMetrics {
  const s = state();
  const now = Date.now();
  return {
    concurrent: s.inFlight,
    peakConcurrent: s.peakInFlight,
    rpm: ringSum(s.requests, now),
    tpm: ringSum(s.tokens, now),
    tpmInput: ringSum(s.inputTokens, now),
    tpmOutput: ringSum(s.outputTokens, now),
    windowSeconds: WINDOW_SECONDS,
    since: new Date(s.startedAt).toISOString(),
    at: new Date(now).toISOString(),
  };
}
