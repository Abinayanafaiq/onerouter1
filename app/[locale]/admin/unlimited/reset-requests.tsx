"use client";

import { useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";

export function ResetRequests({ orderId, email, plan, count, snapshot }: {
  orderId: string;
  email: string;
  plan: string;
  count: number;
  snapshot: string;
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

  async function reset() {
    if (saving) return;
    setSaving(true);
    try {
      const response = await fetch("/api/admin/unlimited/" + encodeURIComponent(orderId) + "/reset", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ snapshot }),
      });
      const data = await response.json();
      if (!response.ok || !data.success) {
        setError(data.error || "Slot request belum direset.");
        return;
      }
      refresh();
    } catch {
      setError("Konfirmasi belum diterima. Muat ulang untuk memeriksa request aktif.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <button type="button" aria-haspopup="dialog" aria-label={"Reset request untuk " + email}
        onClick={() => { setError(""); dialog.current?.showModal(); }}
        className="min-h-9 cursor-pointer rounded-lg px-3 text-xs font-medium text-amber-200 hover:bg-amber-300/10">
        Reset request
      </button>
      <dialog ref={dialog} aria-labelledby={title} onCancel={e => { if (saving) e.preventDefault(); }}
        className="fixed inset-0 m-auto max-h-[92dvh] w-[min(92vw,440px)] overflow-y-auto rounded-2xl border border-white/10 bg-[#19191c] p-6 text-left text-sm text-white shadow-2xl backdrop:bg-black/75">
        <h2 id={title} className="text-xl font-semibold">Reset {count} request aktif?</h2>
        <p className="mt-4 font-medium [overflow-wrap:anywhere]">{email}</p>
        <p className="text-zinc-400 [overflow-wrap:anywhere]">{plan}</p>
        <p className="my-4 leading-relaxed text-zinc-300">
          Gunakan jika request macet. Slot langsung dibebaskan. Request yang masih berjalan bisa terputus
          dalam 40 detik. Reset tidak mengubah masa aktif atau stok penjualan.
        </p>
        {error && <p role="alert" className="mb-4 text-red-300">{error}</p>}
        <div className="flex flex-wrap justify-end gap-3">
          <button type="button" disabled={saving} onClick={() => dialog.current?.close()}
            className="cursor-pointer px-3 py-2 text-zinc-300 hover:text-white">Batal</button>
          <button type="button" disabled={saving} onClick={error ? refresh : reset}
            className="min-h-11 cursor-pointer rounded-lg bg-[#ffb380] px-4 font-semibold text-[#29190f] disabled:opacity-50">
            {saving ? "Mereset…" : error ? "Muat ulang" : "Reset request"}
          </button>
        </div>
      </dialog>
    </>
  );
}
