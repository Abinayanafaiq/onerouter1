"use client";

import { useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";

export function CancelOrder({ orderId, email, packageName, amount, hasProof }: {
  orderId: string;
  email: string;
  packageName: string;
  amount: number;
  hasProof: boolean;
}) {
  const router = useRouter();
  const title = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  function refresh() {
    dialog.current?.close();
    router.refresh();
  }

  async function cancel() {
    if (saving) return;
    setSaving(true);
    try {
      const response = await fetch("/api/admin/orders/decide", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderId, action: "cancel" }),
      });
      const data = await response.json();
      if (!response.ok || !data.success) {
        setError(data.error || "Order belum dibatalkan.");
        return;
      }
      refresh();
    } catch {
      setError("Konfirmasi belum diterima. Muat ulang untuk memeriksa status order.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <button type="button" aria-haspopup="dialog" aria-label={"Batalkan order " + email}
        onClick={() => { setError(""); dialog.current?.showModal(); }}
        className="cursor-pointer whitespace-nowrap rounded-md border border-red-800 px-2.5 py-1 text-xs font-medium text-red-400 transition hover:bg-red-950/50">
        Batalkan
      </button>
      <dialog ref={dialog} aria-labelledby={title} onCancel={e => { if (saving) e.preventDefault(); }}
        className="fixed inset-0 m-auto max-h-[92dvh] w-[min(92vw,440px)] overflow-y-auto rounded-2xl border border-white/10 bg-[#19191c] p-6 text-left text-sm text-white shadow-2xl backdrop:bg-black/75">
        <h2 id={title} className="text-xl font-semibold">Batalkan order ini?</h2>
        <p className="mt-4 font-medium [overflow-wrap:anywhere]">{email}</p>
        <p className="text-zinc-400 [overflow-wrap:anywhere]">
          {packageName} · Rp{amount.toLocaleString("id-ID")}
        </p>
        {hasProof && (
          <p className="mt-4 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-amber-200">
            Pembeli sudah mengunggah bukti pembayaran. Periksa dulu di detail order.
          </p>
        )}
        <p className="my-4 leading-relaxed text-zinc-300">
          Stok yang ditahan order ini langsung kembali. Link pembayaran yang sudah dibuka pembeli mungkin
          masih bisa dibayar sampai masa berlakunya habis. Pembatalan tidak bisa diurungkan.
        </p>
        {error && <p role="alert" className="mb-4 text-red-300">{error}</p>}
        <div className="flex flex-wrap justify-end gap-3">
          <button type="button" disabled={saving} onClick={() => dialog.current?.close()}
            className="cursor-pointer px-3 py-2 text-zinc-300 hover:text-white">Kembali</button>
          <button type="button" disabled={saving} onClick={error ? refresh : cancel}
            className="min-h-11 cursor-pointer rounded-lg bg-red-600 px-4 font-semibold text-white hover:bg-red-700 disabled:opacity-50">
            {saving ? "Membatalkan…" : error ? "Muat ulang" : "Batalkan order"}
          </button>
        </div>
      </dialog>
    </>
  );
}
