"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Link } from "@/i18n/navigation";
import { ALL_PROVIDERS } from "@/app/lib/providers";

const input = "mt-1.5 block h-10 w-full rounded-lg border bg-neutral-950 px-3 text-sm text-neutral-100 placeholder:text-neutral-400 focus-visible:outline-2 focus-visible:outline-lime-400";
const prices = [
  ["inputPricePerMillion", "Input"],
  ["cachedInputPricePerMillion", "Cache input"],
  ["outputPricePerMillion", "Output"],
] as const;

export function PaygModelCreator() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    const fields = new FormData(event.currentTarget);
    const body = {
      name: fields.get("name"),
      modelId: fields.get("modelId"),
      masterId: fields.get("masterId"),
      provider: fields.get("provider"),
      contextWindow: fields.get("contextWindow"),
      description: fields.get("description"),
      sort: Number(fields.get("sort")),
      inputPricePerMillion: Number(fields.get("inputPricePerMillion")),
      outputPricePerMillion: Number(fields.get("outputPricePerMillion")),
      cachedInputPricePerMillion: fields.get("cachedInputPricePerMillion") === ""
        ? null : Number(fields.get("cachedInputPricePerMillion")),
      supportsText: fields.has("supportsText"),
      supportsImages: fields.has("supportsImages"),
      supportsStreaming: fields.has("supportsStreaming"),
      enabled: fields.has("enabled"),
    };
    setSaving(true);
    setError("");
    try {
      const response = await fetch("/api/admin/models", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const result = await response.json();
      if (!response.ok || !result.success) {
        setError(result.error || "Gagal menyimpan model.");
        return;
      }
      setMessage(`Model ${result.model.modelId} berhasil ditambahkan dan ${result.model.enabled ? "sudah aktif" : "masih nonaktif"}.`);
      setOpen(false);
      router.refresh();
    } catch {
      setError("Koneksi terputus. Periksa daftar model sebelum mencoba lagi.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold text-neutral-100">Model PAYG</h2>
        <button
          type="button" aria-expanded={open} aria-controls="payg-create" disabled={saving}
          onClick={() => { setMessage(""); setError(""); setOpen(!open); }}
          className="rounded-lg bg-lime-400 px-3.5 py-2 text-sm font-semibold text-black hover:bg-lime-300 disabled:opacity-60"
        >
          {open ? "Tutup formulir" : "+ Tambah Model PAYG"}
        </button>
      </div>
      {message && (
        <p role="status" className="text-sm text-lime-300">
          {message} <Link className="underline" href="/admin/settings#routing-payg">Atur upstream</Link>
        </p>
      )}
      {open && (
        <form id="payg-create" onSubmit={save} className="rounded-xl border bg-neutral-900 p-4 sm:p-5">
          <fieldset disabled={saving} className="min-w-0 space-y-5 text-sm text-neutral-300">
            <legend className="text-base font-semibold text-white">Tambah Model PAYG</legend>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <label>Nama model
                <input name="name" className={input} required placeholder="GLM 5.3" />
              </label>
              <label>Penyedia
                <input name="provider" className={input} required list="payg-providers" placeholder="Pilih atau ketik nama penyedia" />
                <datalist id="payg-providers">
                  {[...ALL_PROVIDERS, "prokuy", "9inference"].map((p) => <option key={p} value={p} />)}
                </datalist>
              </label>
              <label>Jendela konteks (opsional)
                <input name="contextWindow" className={input} placeholder="128K atau 1M" />
              </label>
              <label>ID publik
                <input name="modelId" className={input} required spellCheck={false} placeholder="glm-5.3" />
              </label>
              <label>ID master (opsional)
                <input name="masterId" className={input} spellCheck={false} placeholder="Ikuti ID publik" />
              </label>
              <label>Urutan tampilan
                <input name="sort" className={input} type="number" step="1" defaultValue="0" />
              </label>
              <label className="sm:col-span-2 lg:col-span-3">Deskripsi (opsional)
                <input name="description" className={input} placeholder="Jelaskan kemampuan utama model" />
              </label>
            </div>
            <p className="text-xs leading-relaxed text-neutral-400">
              ID publik digunakan oleh pengguna API. ID master harus sesuai dengan nama model di upstream utama.
              Untuk upstream lain, atur pemetaan ID di Pengaturan setelah menyimpan.
            </p>
            <div className="space-y-3 border-t pt-4">
              <h3 className="font-semibold text-white">Harga per 1 juta token (Rp)</h3>
              <div className="grid gap-4 sm:grid-cols-3">
                {prices.map(([key, label]) => {
                  const cache = key === "cachedInputPricePerMillion";
                  return (
                    <label key={key}>{label}
                      <input type="number" name={key} className={input} required={!cache}
                        min="0" max="99999999.9999" step="0.0001" placeholder={cache ? "Ikuti harga input" : "Masukkan harga"} />
                    </label>
                  );
                })}
              </div>
              <p className="text-xs text-neutral-400">Kosongkan harga cache untuk mengikuti tarif input. Isi 0 jika gratis.</p>
            </div>
            <div className="flex flex-wrap gap-x-6 gap-y-3 border-t pt-4">
              <label><input type="checkbox" name="supportsText" className="accent-lime-400" defaultChecked /> Teks</label>
              <label><input type="checkbox" name="supportsImages" className="accent-lime-400" /> Gambar</label>
              <label><input type="checkbox" name="supportsStreaming" className="accent-lime-400" defaultChecked /> Streaming</label>
              <label><input type="checkbox" name="enabled" className="accent-lime-400" /> Langsung aktifkan model</label>
            </div>
            {error && <p role="alert" className="text-sm text-red-400">{error}</p>}
            <div className="flex items-center justify-end gap-3">
              <button type="button" onClick={() => setOpen(false)} className="rounded-lg px-4 py-2 hover:bg-white/5">Batal</button>
              <button type="submit" className="rounded-lg bg-lime-400 px-4 py-2 font-semibold text-black hover:bg-lime-300 disabled:opacity-60">
                {saving ? "Menyimpan…" : "Simpan model"}
              </button>
            </div>
          </fieldset>
        </form>
      )}
    </section>
  );
}
