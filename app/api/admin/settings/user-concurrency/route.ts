import { NextResponse } from "next/server";
import { auth } from "@/app/lib/auth";
import {
  getUserConcurrencyLimit,
  setUserConcurrencyLimit,
  MAX_USER_CONCURRENCY_LIMIT,
} from "@/app/lib/user-concurrency";
import { writeAuditLog } from "@/app/lib/audit-log";
import { checkRateLimit } from "@/app/lib/rate-limit";

export const dynamic = "force-dynamic";

const ADMIN_MUTATION_LIMIT = 20;

async function requireAdminSession() {
  const session = await auth();
  if (!session?.user) {
    return { error: NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 }) };
  }
  if (session.user?.role !== "ADMIN") {
    return { error: NextResponse.json({ success: false, error: "Forbidden" }, { status: 403 }) };
  }
  return { actorId: (session.user as { id?: string }).id ?? null };
}

/** Batas request berjalan bersamaan per user (0 = tanpa batas). */
export async function GET() {
  try {
    const guard = await requireAdminSession();
    if (guard.error) return guard.error;
    return NextResponse.json({ success: true, limit: await getUserConcurrencyLimit() });
  } catch (e) {
    console.error("[admin/settings/user-concurrency GET] exception:", e);
    return NextResponse.json({ success: false, error: "Internal error" }, { status: 500 });
  }
}

/** Body: { limit: number } — bilangan bulat 0..MAX (0 = tanpa batas). */
export async function POST(request: Request) {
  try {
    const guard = await requireAdminSession();
    if (guard.error) return guard.error;
    const { actorId } = guard;

    const rl = checkRateLimit(`admin-user-concurrency:${actorId ?? "anon"}`, ADMIN_MUTATION_LIMIT);
    if (!rl.allowed) {
      return NextResponse.json(
        { success: false, error: "Rate limit exceeded for admin mutations" },
        { status: 429, headers: { "Retry-After": String(rl.retryAfter) } },
      );
    }

    const body = (await request.json().catch(() => ({}))) as { limit?: unknown };
    const limit = typeof body.limit === "number" ? body.limit : Number(body.limit);
    if (!Number.isInteger(limit) || limit < 0 || limit > MAX_USER_CONCURRENCY_LIMIT) {
      return NextResponse.json(
        { success: false, error: `Batas harus bilangan bulat 0–${MAX_USER_CONCURRENCY_LIMIT} (0 = tanpa batas)` },
        { status: 400 },
      );
    }

    const before = await getUserConcurrencyLimit();
    const saved = await setUserConcurrencyLimit(limit);
    await writeAuditLog({
      actorUserId: actorId,
      action: "user_concurrency_limit.update",
      target: `${before} -> ${saved}`,
    });
    return NextResponse.json({ success: true, limit: saved });
  } catch (e) {
    console.error("[admin/settings/user-concurrency POST] exception:", e);
    return NextResponse.json({ success: false, error: "Internal error" }, { status: 500 });
  }
}
