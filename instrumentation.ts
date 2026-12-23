export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { setDefaultResultOrder } = await import("dns");
    setDefaultResultOrder("ipv4first");
    const { isMaintenanceMode } = await import("@/app/lib/maintenance");
    if (isMaintenanceMode()) {
      console.log("[instrumentation] Maintenance mode aktif, database dilewati.");
      return;
    }
    const { ensureAdminUser } = await import("@/app/lib/auth");
    await ensureAdminUser();
    console.log("[instrumentation] Admin user ensured.");
    // Hanya di production: dev lokal bisa saja menunjuk ke DB production.
    if (process.env.NODE_ENV === "production") {
      const { schedulePlanOrderCleanup } = await import("@/app/lib/plan-order-cleanup");
      schedulePlanOrderCleanup();
    }
    if (process.env.NODE_ENV === "production" && process.env.LOG_RETENTION !== "off") {
      const { scheduleLogRetention } = await import("@/app/lib/log-retention");
      scheduleLogRetention();
    }
  }
}