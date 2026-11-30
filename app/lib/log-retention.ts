import { prisma } from "./prisma";

// Masa simpan log detail. Setelah lewat, baris diringkas per hari ke tabel
// *Archive lalu dihapus, supaya total sepanjang masa tetap utuh.
// ApiRequestLog minimal 31 hari karena halaman status membaca 30 hari terakhir.
export const USAGE_LOG_RETENTION_DAYS = 90;
export const API_REQUEST_LOG_RETENTION_DAYS = 35;
// Reservasi yang sudah SETTLED/RELEASED tidak pernah dibaca lagi.
export const TOKEN_RESERVATION_RETENTION_DAYS = 1;

const BATCH_SIZE = 5000;
// Jeda antar batch supaya pool koneksi tetap longgar untuk request user.
const BATCH_PAUSE_MS = 100;
const RUN_BUDGET_MS = 15 * 60_000;
const DAY_MS = 86_400_000;
const WIB_OFFSET_MS = 7 * 3_600_000;

/** Awal hari (00:00 WIB) `days` hari yang lalu, supaya arsip selalu berisi hari penuh. */
export function wibDayStart(days: number, now = Date.now()): Date {
  const todayWib = Math.floor((now + WIB_OFFSET_MS) / DAY_MS) * DAY_MS;
  return new Date(todayWib - WIB_OFFSET_MS - days * DAY_MS);
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function purgeTokenReservations(cutoff: Date) {
  return prisma.$executeRaw`
    DELETE FROM public."TokenReservation"
    WHERE "id" IN (
      SELECT "id" FROM public."TokenReservation"
      WHERE "createdAt" < ${cutoff} AND "status" IN ('SETTLED', 'RELEASED')
      LIMIT ${BATCH_SIZE}
      FOR UPDATE SKIP LOCKED
    )
  `;
}

/** Jumlah baris log yang dihapus (bukan jumlah baris arsip yang ditulis). */
async function deletedCount(rows: Promise<{ n: number }[]>): Promise<number> {
  return (await rows)[0]?.n ?? 0;
}

// Hapus + ringkas dalam satu statement: atomik, dan aman dijalankan paralel
// oleh beberapa instance (SKIP LOCKED).
function archiveUsageLogs(cutoff: Date) {
  return deletedCount(prisma.$queryRaw<{ n: number }[]>`
    WITH del AS (
      DELETE FROM public."UsageLog"
      WHERE "id" IN (
        SELECT "id" FROM public."UsageLog"
        WHERE "createdAt" < ${cutoff}
        LIMIT ${BATCH_SIZE}
        FOR UPDATE SKIP LOCKED
      )
      RETURNING "createdAt", "userId", "modelId", "model", "provider", "status",
                "inputTokens", "outputTokens", "totalTokens", "totalCost"
    ), ins AS (
    INSERT INTO public."UsageLogArchive" AS a
      ("day", "userId", "modelId", "model", "provider", "status",
       "requests", "inputTokens", "outputTokens", "totalTokens", "totalCost")
    SELECT (("createdAt" AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Jakarta')::date,
           COALESCE("userId", ''), COALESCE("modelId", ''), "model", "provider", "status",
           count(*), sum("inputTokens"), sum("outputTokens"), sum("totalTokens"), sum("totalCost")
    FROM del
    GROUP BY 1, 2, 3, 4, 5, 6
    ON CONFLICT ("day", "userId", "modelId", "model", "provider", "status") DO UPDATE SET
      "requests" = a."requests" + EXCLUDED."requests",
      "inputTokens" = a."inputTokens" + EXCLUDED."inputTokens",
      "outputTokens" = a."outputTokens" + EXCLUDED."outputTokens",
      "totalTokens" = a."totalTokens" + EXCLUDED."totalTokens",
      "totalCost" = a."totalCost" + EXCLUDED."totalCost"
    )
    SELECT count(*)::int AS n FROM del
  `);
}

function archiveApiRequestLogs(cutoff: Date) {
  return deletedCount(prisma.$queryRaw<{ n: number }[]>`
    WITH del AS (
      DELETE FROM public."ApiRequestLog"
      WHERE "id" IN (
        SELECT "id" FROM public."ApiRequestLog"
        WHERE "createdAt" < ${cutoff}
        LIMIT ${BATCH_SIZE}
        FOR UPDATE SKIP LOCKED
      )
      RETURNING "createdAt", "apiKeyId", "userId", "model", "provider", "success",
                "inputTokens", "outputTokens", "totalTokens", "totalCost", "responseTime"
    ), ins AS (
    INSERT INTO public."ApiRequestLogArchive" AS a
      ("day", "apiKeyId", "userId", "model", "provider", "success",
       "requests", "inputTokens", "outputTokens", "totalTokens", "totalCost", "responseTimeSum")
    SELECT (("createdAt" AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Jakarta')::date,
           "apiKeyId", COALESCE("userId", ''), "model", "provider", "success",
           count(*), sum("inputTokens"), sum("outputTokens"), sum("totalTokens"), sum("totalCost"),
           sum("responseTime")
    FROM del
    GROUP BY 1, 2, 3, 4, 5, 6
    ON CONFLICT ("day", "apiKeyId", "userId", "model", "provider", "success") DO UPDATE SET
      "requests" = a."requests" + EXCLUDED."requests",
      "inputTokens" = a."inputTokens" + EXCLUDED."inputTokens",
      "outputTokens" = a."outputTokens" + EXCLUDED."outputTokens",
      "totalTokens" = a."totalTokens" + EXCLUDED."totalTokens",
      "totalCost" = a."totalCost" + EXCLUDED."totalCost",
      "responseTimeSum" = a."responseTimeSum" + EXCLUDED."responseTimeSum"
    )
    SELECT count(*)::int AS n FROM del
  `);
}

async function drain(step: () => Promise<number>, deadline: number): Promise<number> {
  let total = 0;
  while (Date.now() < deadline) {
    const n = await step();
    total += n;
    if (n < BATCH_SIZE) break;
    await sleep(BATCH_PAUSE_MS);
  }
  return total;
}

export type RetentionResult = { tokenReservations: number; apiRequestLogs: number; usageLogs: number };

export async function runLogRetention(): Promise<RetentionResult> {
  const deadline = Date.now() + RUN_BUDGET_MS;
  const tokenReservations = await drain(
    () => purgeTokenReservations(wibDayStart(TOKEN_RESERVATION_RETENTION_DAYS)),
    deadline,
  );
  const apiRequestLogs = await drain(
    () => archiveApiRequestLogs(wibDayStart(API_REQUEST_LOG_RETENTION_DAYS)),
    deadline,
  );
  const usageLogs = await drain(() => archiveUsageLogs(wibDayStart(USAGE_LOG_RETENTION_DAYS)), deadline);
  return { tokenReservations, apiRequestLogs, usageLogs };
}

let running = false;

/** Jalankan retensi berkala. Dipanggil sekali dari instrumentation.ts. */
export function scheduleLogRetention() {
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      const r = await runLogRetention();
      if (r.tokenReservations || r.apiRequestLogs || r.usageLogs) {
        console.log("[log-retention]", r);
      }
    } catch (e) {
      console.error("[log-retention] failed:", e);
    } finally {
      running = false;
    }
  };
  setTimeout(tick, 5 * 60_000).unref();
  setInterval(tick, 6 * 3_600_000).unref();
}
