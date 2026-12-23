import { cancelPending } from "./package-orders";
import { expiredPlanOrders } from "./pending-expiry";

const INTERVAL_MS = 60_000;
let running = false;

async function tick() {
  if (running) return;
  running = true;
  try {
    const { count } = await cancelPending(expiredPlanOrders(), "Dibatalkan otomatis: tidak dibayar sampai batas waktu");
    if (count) console.log(`[plan-order-cleanup] ${count} order Unlimited dibatalkan, slot dikembalikan`);
  } catch (e) {
    console.error("[plan-order-cleanup] failed:", e);
  } finally {
    running = false;
  }
}

/** Kembalikan slot Unlimited dari order yang tidak dibayar. Dipanggil sekali dari instrumentation.ts. */
export function schedulePlanOrderCleanup() {
  setInterval(tick, INTERVAL_MS).unref();
}
