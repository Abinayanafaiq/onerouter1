"use client";

import { useState } from "react";

export function UserConcurrencyForm({ initialLimit, max }: { initialLimit: number; max: number }) {
  const [saved, setSaved] = useState(initialLimit);
  const [value, setValue] = useState(String(initialLimit));
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  function flash() {
    setTimeout(() => {
      setMsg(null);
      setError(null);
    }, 3500);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    const n = Number(value.trim());
    if (!Number.isInteger(n) || n < 0 || n > max) {
      setError(`Isi bilangan bulat 0–${max}`);
      flash();
      return;
    }
    setSaving(true);
    setMsg(null);
    setError(null);
    try {
      const res = await fetch("/api/admin/settings/user-concurrency", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ limit: n }),
      });
      const data = (await res.json()) as { success: boolean; limit?: number; error?: string };
      if (data.success && typeof data.limit === "number") {
        setSaved(data.limit);
        setValue(String(data.limit));
        setMsg(data.limit === 0 ? "Disimpan: tanpa batas" : `Disimpan: maks ${data.limit} request bersamaan per user`);
      } else {
        setError(data.error || "Gagal menyimpan");
      }
    } catch {
      setError("Koneksi gagal");
    } finally {
      setSaving(false);
      flash();
    }
  }

  return (
    <div className="border border-neutral-800 rounded-lg p-4 bg-neutral-900 space-y-4">
      <div>
        <h2 className="text-sm font-medium text-neutral-300">Batas Konkuren per User</h2>
        <p className="text-xs text-neutral-500 mt-0.5">
          Jumlah maksimal request chat yang boleh berjalan bersamaan untuk satu user (gabungan semua API key,
          termasuk stream yang masih berjalan). Request berikutnya ditolak 429 sampai salah satu selesai.
          Isi <code className="font-mono">0</code> untuk tanpa batas. Perubahan berlaku langsung.
        </p>
      </div>

      <form onSubmit={handleSave} className="flex gap-2 items-center">
        <input
          type="number"
          min={0}
          max={max}
          step={1}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          className="w-28 px-3 py-2 bg-neutral-950 border border-neutral-700 rounded-md text-sm text-neutral-200 font-mono"
        />
        <span className="text-xs text-neutral-500">request / user</span>
        <button
          type="submit"
          disabled={saving || value.trim() === "" || value.trim() === String(saved)}
          className="ml-auto bg-neutral-100 text-neutral-900 px-4 py-2 rounded-md text-xs font-medium hover:bg-neutral-300 disabled:opacity-50 transition shrink-0"
        >
          {saving ? "Menyimpan..." : "Simpan"}
        </button>
      </form>

      <div className="flex items-center gap-3">
        <span className="text-xs text-neutral-500">
          Aktif sekarang: {saved === 0 ? "tanpa batas" : `${saved} request bersamaan`}
        </span>
        {msg && <span className="text-xs text-green-400">{msg}</span>}
        {error && <span className="text-xs text-red-400">{error}</span>}
      </div>
    </div>
  );
}
