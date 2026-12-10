import { NextResponse } from "next/server";
import { auth } from "@/app/lib/auth";
import { getLiveMetrics } from "@/app/lib/live-metrics";

export const dynamic = "force-dynamic";

// Metrik live dari memori proses server — tidak menyentuh database.
export async function GET() {
  try {
    const session = await auth();
    if (!session?.user) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }
    if (session.user?.role !== "ADMIN") {
      return NextResponse.json({ success: false, error: "Forbidden" }, { status: 403 });
    }
    return NextResponse.json(
      { success: true, metrics: getLiveMetrics() },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (e) {
    console.error("[admin/live-metrics GET] exception:", e);
    return NextResponse.json({ success: false, error: "Internal error" }, { status: 500 });
  }
}
