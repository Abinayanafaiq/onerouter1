"use client";

import { useState } from "react";

/**
 * Tombol on/off pengiriman `safety_identifier` ke upstream untuk satu model.
 * Aktifkan hanya untuk model di mitra yang mendukung field ini (mis. model
 * uncensored dengan reseller attribution) — mitra lain bisa menolak request.
 */
export function SafetyIdentifierToggle({ modelId, initialEnabled }: { modelId: string; initialEnabled: boolean }) {
  const [enabled, setEnabled] = useState(initialEnabled);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function toggle() {
    const next = !enabled;
    if (next && !window.confirm(
      `Kirim safety_identifier untuk ${modelId}?\n\nPastikan semua upstream yang melayani model ini mendukung field safety_identifier, karena upstream lain bisa menolak request (400).`,
    )) return;
    setSaving(true);
    setMessage(null);
    try {
      const response = await fetch("/api/admin/settings/safety-identifier", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ modelId, enabled: next }),
      });
      const data = await response.json() as { success: boolean; error?: string };
      if (!data.success) throw new Error(data.error || "Gagal menyimpan");
      setEnabled(next);
      setMessage("Tersimpan");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Gagal menyimpan");
    } finally {
      setSaving(false);
      setTimeout(() => setMessage(null), 2000);
    }
  }

  return (
    <span className="inline-flex items-center gap-2">
      <button
        type="button"
        disabled={saving}
        onClick={toggle}
        title="Kirim hash pelanggan sebagai safety_identifier ke upstream (reseller attribution)"
        className={`rounded-md px-3 py-1.5 text-xs transition disabled:opacity-50 ${enabled ? "border border-amber-400/40 bg-amber-400/10 text-amber-300 hover:bg-amber-400/20" : "border border-neutral-700 text-neutral-300 hover:bg-neutral-800"}`}
      >
        safety_identifier: {enabled ? "On" : "Off"}
      </button>
      {message && <span className="text-[10px] text-neutral-500">{message}</span>}
    </span>
  );
}
