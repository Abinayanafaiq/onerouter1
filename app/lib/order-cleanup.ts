import { cancelPending } from "./package-orders";
import { expiredOrders } from "./pending-expiry";

const INTERVAL_MS = 60_000;
let running = false;

async function tick() {
  if (running) return;
  running = true;
  try {
    const { count } = await cancelPending(expiredOrders(), "Dibatalkan otomatis: tidak dibayar sampai batas waktu");
    if (count) console.log(`[order-cleanup] ${count} order yang tidak dibayar dibatalkan, stok dikembalikan`);
  } catch (e) {
    console.error("[order-cleanup] failed:", e);
  } finally {
    running = false;
  }
}

/** Kembalikan stok plan dan paket dari order yang tidak dibayar. Dipanggil sekali dari instrumentation.ts. */
export function scheduleOrderCleanup() {
  setInterval(tick, INTERVAL_MS).unref();
}
