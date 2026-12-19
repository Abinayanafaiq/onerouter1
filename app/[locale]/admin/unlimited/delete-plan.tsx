"use client";

import { useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { formatPlanDate } from "@/app/lib/unlimited";

export function DeletePlan({ orderId, email, plan, expiresAt, granted, expired }: {
  orderId: string;
  email: string;
  plan: string;
  expiresAt: string;
  granted: boolean;
  expired: boolean;
}) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useId();
  const [confirmEmail, setConfirmEmail] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const matches = confirmEmail.trim().toLowerCase() === email.toLowerCase();

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!matches || saving) return;
    setSaving(true);
    setError("");
    try {
      const response = await fetch("/api/admin/unlimited/" + encodeURIComponent(orderId), {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirmEmail, expectedExpiresAt: expiresAt }),
      });
      const data = await response.json();
      if (!response.ok || !data.success) {
        setError(data.error || "Plan belum dihapus.");
        return;
      }
      dialog.current?.close();
      router.refresh();
    } catch {
      setError("Konfirmasi belum diterima. Muat ulang halaman untuk memeriksa status plan.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <button type="button" aria-haspopup="dialog" aria-label={"Hapus plan " + email}
        onClick={() => { setConfirmEmail(""); setError(""); dialog.current?.showModal(); }}
        className="min-h-9 cursor-pointer rounded-lg px-3 text-xs font-medium text-red-300 hover:bg-red-400/10">
        Hapus
      </button>
      <dialog ref={dialog} aria-labelledby={title} onCancel={e => { if (saving) e.preventDefault(); }}
        className="fixed inset-0 m-auto max-h-[92dvh] w-[min(92vw,440px)] overflow-y-auto rounded-2xl border border-white/10 bg-[#19191c] p-5 text-left text-sm text-white shadow-2xl backdrop:bg-black/75 sm:p-6">
        <form onSubmit={submit} className="space-y-5">
          <div>
            <h2 id={title} className="text-xl font-semibold tracking-tight">Hapus plan pengguna?</h2>
            <p className="mt-2 leading-relaxed text-zinc-300">Akses lewat API key plan ini akan dicabut. Plan yang dihapus tidak bisa diperpanjang.</p>
          </div>
          <div className="space-y-1 rounded-xl bg-black/25 p-3 [overflow-wrap:anywhere]">
            <p className="font-medium">{email}</p>
            <p className="text-zinc-300">{plan}</p>
            <p className="text-xs text-zinc-400">Akhir masa aktif · {formatPlanDate(new Date(expiresAt))}</p>
          </div>
          <p className="leading-relaxed text-zinc-300">
            {granted ? "Plan pemberian admin tidak memengaruhi stok." : expired
              ? "Slot plan ini sudah kembali saat masa aktif berakhir."
              : "Satu slot akan tersedia kembali."}
            {" "}Riwayat pembayaran dan total token tetap tersimpan. Tidak ada pengembalian dana otomatis.
          </p>
          <label className="block">
            Ketik email pemilik untuk mengonfirmasi
            <input type="text" inputMode="email" autoComplete="off" autoCapitalize="none" spellCheck={false}
              value={confirmEmail} onChange={e => setConfirmEmail(e.target.value)} required disabled={saving}
              className="mt-2 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2.5 text-base focus-visible:outline-red-300" />
          </label>
          {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
          <div className="flex items-center justify-end gap-3">
            <button type="button" disabled={saving} onClick={() => dialog.current?.close()}
              className="cursor-pointer px-3 py-2 text-zinc-300 hover:text-white">Batal</button>
            <button type="submit" disabled={!matches || saving}
              className="min-h-11 cursor-pointer rounded-lg bg-red-300 px-4 text-sm font-semibold text-red-950 disabled:cursor-not-allowed disabled:opacity-40">
              {saving ? "Menghapus…" : "Hapus plan"}
            </button>
          </div>
        </form>
      </dialog>
    </>
  );
}
