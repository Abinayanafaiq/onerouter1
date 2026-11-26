import { NextResponse } from "next/server";
import { auth } from "@/app/lib/auth";
import { getSafetyIdentifierModels, setSafetyIdentifierForModel } from "@/app/lib/safety-identifier";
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

/** Daftar model ID yang mengirim safety_identifier ke upstream. */
export async function GET() {
  try {
    const guard = await requireAdminSession();
    if (guard.error) return guard.error;
    return NextResponse.json({ success: true, models: [...(await getSafetyIdentifierModels())].sort() });
  } catch (e) {
    console.error("[admin/settings/safety-identifier GET] exception:", e);
    return NextResponse.json({ success: false, error: "Internal error" }, { status: 500 });
  }
}

/** Body: { modelId: string, enabled: boolean } */
export async function POST(request: Request) {
  try {
    const guard = await requireAdminSession();
    if (guard.error) return guard.error;
    const { actorId } = guard;

    const rl = checkRateLimit(`admin-safety-identifier:${actorId ?? "anon"}`, ADMIN_MUTATION_LIMIT);
    if (!rl.allowed) {
      return NextResponse.json(
        { success: false, error: "Rate limit exceeded for admin mutations" },
        { status: 429, headers: { "Retry-After": String(rl.retryAfter) } },
      );
    }

    const body = (await request.json()) as { modelId?: unknown; enabled?: unknown };
    const modelId = typeof body.modelId === "string" ? body.modelId.trim() : "";
    if (!modelId || modelId.length > 200 || typeof body.enabled !== "boolean") {
      return NextResponse.json({ success: false, error: "modelId dan enabled wajib diisi" }, { status: 400 });
    }

    const models = await setSafetyIdentifierForModel(modelId, body.enabled);
    await writeAuditLog({
      actorUserId: actorId,
      action: body.enabled ? "safety_identifier.enable" : "safety_identifier.disable",
      target: modelId,
    });
    return NextResponse.json({ success: true, models: [...models].sort() });
  } catch (e) {
    console.error("[admin/settings/safety-identifier POST] exception:", e);
    return NextResponse.json({ success: false, error: "Internal error" }, { status: 500 });
  }
}
