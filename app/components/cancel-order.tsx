"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";

export function CancelOrder({ orderId, onCancelled }: { orderId: string; onCancelled?: () => void }) {
  const t = useTranslations("PendingOrder");
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function cancel() {
    if (saving) return;
    setSaving(true);
    setError("");
    try {
      const res = await fetch("/api/orders/cancel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderId }),
      });
      const data = (await res.json()) as { success: boolean; error?: string };
      if (data.success) {
        onCancelled?.();
        router.refresh();
        return;
      }
      setError(data.error || t("failed"));
      // Status sudah berubah, misalnya baru saja dibayar.
      if (res.status === 409) router.refresh();
    } catch {
      setError(t("failed"));
    }
    setSaving(false);
  }

  return (
    <div className="text-sm">
      {asking ? (
        <div role="group" aria-label={t("cancel")} className="space-y-3 rounded-xl border border-red-400/30 bg-red-400/[0.07] p-3.5 text-left">
          <p className="leading-relaxed text-red-200">{t("confirm")}</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={cancel} disabled={saving}
              className="min-h-11 cursor-pointer rounded-lg bg-red-600 px-4 font-semibold text-white transition hover:bg-red-700 disabled:opacity-50">
              {saving ? t("cancelling") : t("yes")}
            </button>
            <button type="button" onClick={() => { setAsking(false); setError(""); }} disabled={saving} autoFocus
              className="min-h-11 cursor-pointer rounded-lg border border-white/15 px-4 font-medium text-zinc-200 transition hover:bg-white/[0.06] disabled:opacity-50">
              {t("back")}
            </button>
          </div>
        </div>
      ) : (
        <button type="button" onClick={() => setAsking(true)}
          className="min-h-11 cursor-pointer rounded-lg border border-white/15 px-4 font-medium text-zinc-200 transition hover:bg-white/[0.06]">
          {t("cancel")}
        </button>
      )}
      {error && <p role="alert" className="mt-2 text-red-400">{error}</p>}
    </div>
  );
}

/** Pemberitahuan untuk pesanan yang masih menunggu dibayar. */
export function PendingOrder({ orderId, name }: { orderId: string; name: string }) {
  const t = useTranslations("PendingOrder");
  return (
    <section aria-label={t("title")} className="space-y-3 rounded-xl border border-amber-300/20 bg-amber-300/10 p-4">
      <div>
        <h2 className="text-sm font-semibold text-amber-200">{t("title")}</h2>
        <p className="mt-1 text-sm leading-relaxed text-zinc-300 [overflow-wrap:anywhere]">{t("body", { name })}</p>
      </div>
      <CancelOrder key={orderId} orderId={orderId} />
    </section>
  );
}
