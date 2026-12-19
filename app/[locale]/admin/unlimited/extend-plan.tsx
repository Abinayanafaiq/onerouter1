"use client";

import { useRef, useState, useId } from "react";
import { useRouter } from "next/navigation";
import { MAX_EXTENSION_DAYS, extendedExpiry, extensionHours, formatPlanDate } from "@/app/lib/unlimited";

export function ExtendPlan({ orderId, email, plan, expiresAt, granted }: {
  orderId: string;
  email: string;
  plan: string;
  expiresAt: string;
  granted: boolean;
}) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [amount, setAmount] = useState("1");
  const [unit, setUnit] = useState("days");
  const [openedAt, setOpenedAt] = useState<Date | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const previous = new Date(expiresAt);
  const hours = extensionHours(Number(amount), unit);
  const expired = openedAt && previous <= openedAt;
  const maximum = unit === "days" ? MAX_EXTENSION_DAYS : MAX_EXTENSION_DAYS * 24;

  function open() {
    setAmount("1");
    setUnit("days");
    setError("");
    setSuccess("");
    setOpenedAt(new Date());
    dialog.current?.showModal();
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (saving || !hours) return;
    setSaving(true);
    setError("");
    try {
      const response = await fetch("/api/admin/unlimited/" + encodeURIComponent(orderId) + "/extend", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ amount: Number(amount), unit, expectedExpiresAt: expiresAt }),
      });
      const data = await response.json();
      if (!response.ok || !data.success) {
        setError(data.error || "Masa aktif belum diperbarui.");
        return;
      }
      setSuccess("Diperpanjang sampai " + formatPlanDate(new Date(data.expiresAt)));
      dialog.current?.close();
      router.refresh();
    } catch {
      setError("Konfirmasi belum diterima. Muat ulang halaman untuk memeriksa masa aktif.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <button type="button" onClick={open} aria-haspopup="dialog" aria-label={"Tambah waktu untuk " + email}
        className="min-h-9 cursor-pointer rounded-lg border border-[#ffb380]/35 bg-[#ffb380]/5 px-3 text-xs font-semibold whitespace-nowrap text-[#ffbe92] hover:bg-[#ffb380]/15">
        + Tambah waktu
      </button>
      {success && <p role="status" className="mt-1 max-w-44 text-xs text-emerald-300">{success}</p>}
      <dialog ref={dialog} aria-labelledby={titleId} onCancel={e => { if (saving) e.preventDefault(); }}
        className="fixed inset-0 m-auto max-h-[92dvh] w-[min(92vw,440px)] overflow-y-auto rounded-2xl border border-white/10 bg-[#19191c] p-5 text-left text-sm text-white shadow-2xl backdrop:bg-black/75 sm:p-6">
        <form onSubmit={submit} className="space-y-5">
          <div>
            <h2 id={titleId} className="text-xl font-semibold tracking-tight">Tambah masa aktif</h2>
            <p className="mt-3 font-medium [overflow-wrap:anywhere]">{email}</p>
            <p className="text-zinc-400 [overflow-wrap:anywhere]">{plan}</p>
          </div>
          <fieldset disabled={saving}>
            <legend className="mb-2 text-xs font-medium text-zinc-300">Tambahan waktu</legend>
            <div className="flex gap-2">
              <input type="number" min={1} max={maximum} step={1} required aria-label="Jumlah waktu"
                value={amount} onChange={e => setAmount(e.target.value)}
                className="min-w-0 flex-1 rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2.5 text-base tabular-nums focus-visible:outline-[#ffb380]" />
              <select aria-label="Satuan waktu" value={unit} onChange={e => setUnit(e.target.value)}
                className="rounded-lg border border-zinc-700 bg-zinc-950 px-4 py-2 focus-visible:outline-[#ffb380]">
                <option value="hours">Jam</option>
                <option value="days">Hari</option>
              </select>
            </div>
          </fieldset>
          <div className="rounded-xl bg-black/25 p-3 text-[13px] tabular-nums">
            <div className="flex flex-wrap justify-between gap-x-2 text-zinc-400">
              <span>Berakhir semula</span><span>{formatPlanDate(previous)}</span>
            </div>
            <div aria-live="polite" className="mt-2 flex flex-wrap justify-between gap-x-2 font-medium text-[#ffc299]">
              <span>Berakhir setelah ditambah</span>
              <span>{hours && openedAt ? formatPlanDate(extendedExpiry(previous, hours, openedAt)) : "—"}</span>
            </div>
          </div>
          <p className="text-xs leading-relaxed text-zinc-400">
            {expired ? "Plan kedaluwarsa akan aktif kembali sejak konfirmasi." : "Tambahan dihitung dari akhir masa aktif."}
            {expired && !granted && " Aktivasi kembali memerlukan satu slot kosong."}
            {" "}Saldo dan total token pengguna tetap sama.
          </p>
          {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
          <div className="flex items-center justify-end gap-3">
            <button type="button" disabled={saving} onClick={() => dialog.current?.close()}
              className="cursor-pointer px-3 py-2 text-zinc-300 hover:text-white">Batal</button>
            <button type="submit" disabled={!hours || saving}
              className="min-h-11 cursor-pointer rounded-lg bg-[#ffb380] px-4 font-semibold text-[#29190f] disabled:opacity-50">
              {saving ? "Menyimpan…" : "Konfirmasi tambahan"}
            </button>
          </div>
        </form>
      </dialog>
    </>
  );
}
