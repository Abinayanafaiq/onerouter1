"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export type PackageData = {
  id: string;
  name: string;
  description: string | null;
  tokenQuota: string;
  concurrency?: number;
  price: number;
  toksPrice: number | null;
  durationDays: number;
  sort: number;
  stock: number;
  capacity?: number;
  inferredCapacity?: boolean;
  isPromo: boolean;
  agentic: boolean;
  productType: string;
  isActive: boolean;
  allowedModels: string[];
};

function Toggle({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
}) {
  return (
    <button
      type="button"
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-5 w-9 items-center rounded-full transition shrink-0 ${
        checked ? "bg-green-500" : "bg-neutral-700"
      }`}
      aria-label={label}
    >
      <span
        className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition ${
          checked ? "translate-x-[18px]" : "translate-x-1"
        }`}
      />
    </button>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="text-xs text-neutral-500 block mb-1">{label}</label>
      {children}
    </div>
  );
}

const compactNumber = new Intl.NumberFormat("id-ID", { notation: "compact" });

const inputClass =
  "w-full px-2.5 py-1.5 border border-neutral-700 rounded-md bg-neutral-950 text-sm font-mono text-neutral-200";

export function PackageEditor({
  pkg,
  onClose,
  availableModels = [],
}: {
  pkg: PackageData | null;
  onClose?: () => void;
  availableModels?: string[];
}) {
  const router = useRouter();
  const isCreate = pkg === null;

  const [form, setForm] = useState({
    name: pkg?.name ?? "",
    description: pkg?.description ?? "",
    concurrency: String(pkg?.concurrency ?? 2),
    tokenQuota: pkg?.tokenQuota ?? "",
    price: String(pkg?.price ?? 0),
    toksPrice: pkg?.toksPrice != null ? String(pkg.toksPrice) : "",
    durationDays: String(pkg?.durationDays ?? 1),
    sort: String(pkg?.sort ?? 0),
    stock: String(pkg?.capacity ?? pkg?.stock ?? 0),
    isPromo: pkg?.isPromo ?? false,
    agentic: pkg?.agentic ?? false,
    productType: pkg?.productType ?? "TOKEN_PACKAGE",
    isActive: pkg?.isActive ?? true,
    allowedModels: pkg?.allowedModels?.join(", ") ?? "",
  });
  const [open, setOpen] = useState(isCreate);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  function set<K extends keyof typeof form>(key: K, value: (typeof form)[K]) {
    setForm((f) => ({ ...f, [key]: value }));
  }

  const unlimited = form.productType === "UNLIMITED";
  const pass = form.productType === "TOKEN_PASS";
  const selected = form.allowedModels.split(",").map(m => m.trim()).filter(Boolean);

  async function save() {
    setSaving(true);
    setMsg(null);
    setError(null);
    try {
      const payload = {
        name: form.name,
        description: form.description || null,
        tokenQuota: unlimited ? "0" : form.tokenQuota,
        concurrency: unlimited || pass ? Number(form.concurrency) : undefined,
        price: parseInt(form.price, 10) || 0,
        // Kosong = null = paket tidak bisa dibeli pakai saldo TOKS.
        toksPrice: form.toksPrice.trim() === "" ? null : parseInt(form.toksPrice, 10) || null,
        durationDays: unlimited || pass ? Number(form.durationDays) : parseInt(form.durationDays, 10) || 1,
        sort: parseInt(form.sort, 10) || 0,
        stock: !isCreate && !pkg?.inferredCapacity && Number(form.stock) === (pkg?.capacity ?? pkg?.stock)
          ? undefined : parseInt(form.stock, 10) || 0,
        isPromo: form.isPromo,
        agentic: unlimited ? undefined : form.agentic,
        productType: form.productType,
        isActive: form.isActive,
        allowedModels: selected,
      };

      const res = await fetch(
        isCreate ? "/api/admin/packages" : "/api/admin/packages/update",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(isCreate ? payload : { id: pkg?.id, ...payload }),
        },
      );
      const data = (await res.json()) as { success: boolean; error?: string };
      if (data.success) {
        setMsg(isCreate ? "Paket dibuat" : "Tersimpan");
        if (isCreate && onClose) {
          onClose();
        }
        router.refresh();
      } else {
        setError(data.error || "Gagal");
      }
    } catch {
      setError("Koneksi gagal");
    }
    setSaving(false);
    setTimeout(() => {
      setMsg(null);
      setError(null);
    }, 2500);
  }

  async function handleDelete() {
    if (!pkg) return;
    if (!confirm(`Hapus paket "${pkg.name}"? Tindakan ini tidak bisa dibatalkan.`)) return;
    setDeleting(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin/packages/${pkg.id}`, { method: "DELETE" });
      const data = (await res.json()) as { success: boolean; error?: string };
      if (data.success) {
        router.refresh();
      } else {
        setError(data.error || "Gagal menghapus");
      }
    } catch {
      setError("Koneksi gagal");
    }
    setDeleting(false);
    setTimeout(() => setError(null), 3500);
  }

  if (!isCreate && !open) {
    const soldOut = pkg.stock <= 0;
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-expanded={false}
        className="w-full flex items-center gap-3 border border-neutral-800 rounded-lg px-4 py-2.5 bg-neutral-900 text-left hover:border-neutral-600 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-neutral-100"
      >
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-medium text-sm text-neutral-200">{pkg.name}</span>
            {unlimited && <span className="text-xs tabular-nums text-neutral-400">{pkg.stock} dari {pkg.capacity} slot tersedia</span>}
            {!pkg.isActive && (
              <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-neutral-800 text-neutral-400">Nonaktif</span>
            )}
            {pkg.isPromo && (
              <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-rose-900/40 text-rose-300">Promo</span>
            )}
            {pkg.agentic && (
              <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-emerald-900/40 text-emerald-300">Khusus agentic</span>
            )}
            {soldOut && (
              <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-red-900/40 text-red-300">Stok habis</span>
            )}
          </div>
          {pkg.allowedModels.length > 0 && (
            <p className="text-[11px] text-neutral-500 font-mono truncate mt-0.5">
              {pkg.allowedModels.join(", ")}
            </p>
          )}
        </div>
        <div className="hidden sm:flex items-center gap-4 text-xs text-neutral-400 font-mono shrink-0">
          <span>{unlimited ? "∞ · " + pkg.concurrency + " bersamaan" : compactNumber.format(Number(pkg.tokenQuota) || 0) + " token" + (pass ? " · " + pkg.concurrency + " bersamaan" : "")}</span>
          <span>Rp{pkg.price.toLocaleString("id-ID")}</span>
          <span>{pkg.durationDays} hari</span>
          {!unlimited && <span>stok {pkg.stock}</span>}
        </div>
        <span aria-hidden="true" className="text-neutral-500 text-xs shrink-0">▾</span>
      </button>
    );
  }

  return (
    <div className="border border-neutral-800 rounded-lg p-4 bg-neutral-900 space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="font-medium text-sm text-neutral-200">
            {isCreate ? unlimited ? "Plan Unlimited baru" : pass ? "Token Pass baru" : "Paket Baru" : pkg.name}
          </span>
          {!isCreate && (
            <code className="text-xs text-neutral-500 font-mono">{pkg.id}</code>
          )}
          <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-neutral-800 text-neutral-400">
            {form.productType}
          </span>
          {!unlimited && !pass && form.allowedModels.trim() && (
            <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-amber-900/40 text-amber-400">
              Paket Khusus
            </span>
          )}
          {!unlimited && form.isPromo && (
            <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-rose-900/40 text-rose-300">Promo</span>
          )}
        </div>
        {!isCreate && (
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-1.5">
              <span className="text-[10px] text-neutral-500">Aktif</span>
              <Toggle
                checked={form.isActive}
                onChange={(v) => set("isActive", v)}
                label="Aktif"
              />
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-expanded={true}
              className="text-xs text-neutral-400 hover:text-neutral-100 transition"
            >
              Tutup ▴
            </button>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <Field label="Nama Paket">
          <input
            type="text"
            value={form.name}
            onChange={(e) => set("name", e.target.value)}
            className={inputClass}
            placeholder="contoh: Paket 100M"
          />
        </Field>
        <Field label="Tipe Produk">
          <select
            disabled={pkg?.productType === "UNLIMITED" || pkg?.productType === "TOKEN_PASS"}
            value={form.productType}
            onChange={(e) => set("productType", e.target.value)}
            className={inputClass}
          >
            <option value="TOKEN_PACKAGE">Paket token</option>
            {(isCreate || pass) && <option value="TOKEN_PASS">Token Pass</option>}
            {(isCreate || unlimited) && <option value="UNLIMITED">Plan Unlimited</option>}
            <option value="LEGACY">LEGACY</option>
          </select>
        </Field>
        {!unlimited && <Field label={pass && Number(form.tokenQuota) > 0 ? `Token Quota (${compactNumber.format(Number(form.tokenQuota))})` : "Token Quota"}>
          <input
            type="number"
            min="0"
            value={form.tokenQuota}
            onChange={(e) => set("tokenQuota", e.target.value)}
            className={inputClass}
            placeholder={pass ? "contoh: 500000000" : "contoh: 20000000"}
          />
        </Field>}
        {(unlimited || pass) && (
          <Field label="Maks. request bersamaan">
            <input type="number" min="1" max="1000" value={form.concurrency}
              onChange={e => set("concurrency", e.target.value)} className={inputClass} />
          </Field>
        )}
        <Field label="Sort Order">
          <input
            type="number"
            value={form.sort}
            onChange={(e) => set("sort", e.target.value)}
            className={inputClass}
          />
        </Field>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Field label="Harga (IDR)">
          <div className="flex items-center gap-1">
            <span className="text-xs text-neutral-600">Rp</span>
            <input
              type="number"
              step="1000"
              min="0"
              value={form.price}
              onChange={(e) => set("price", e.target.value)}
              className={inputClass}
            />
          </div>
        </Field>
        <Field label="Harga TOKS (kosong = nonaktif)">
          <input
            type="number"
            min="1"
            value={form.toksPrice}
            onChange={(e) => set("toksPrice", e.target.value)}
            className={inputClass}
            placeholder="contoh: 50"
          />
        </Field>
        <Field label="Durasi (hari)">
          <input
            type="number"
            min="1"
            value={form.durationDays}
            onChange={(e) => set("durationDays", e.target.value)}
            className={inputClass}
          />
        </Field>
        <Field label={unlimited ? "Kapasitas total (slot)" : "Stok"}>
          <input
            type="number"
            min="0"
            value={form.stock}
            onChange={(e) => set("stock", e.target.value)}
            className={inputClass}
          />
        </Field>
        {unlimited ? <div className="space-y-1 text-xs text-neutral-400">
          {pkg?.inferredCapacity && <p className="text-amber-200">Kapasitas awal dihitung dari stok lama dan riwayat pesanan. Periksa jumlah slot jika stok pernah diisi ulang manual.</p>}
          <p>Satu pembelian memakai satu slot sampai masa aktif berakhir. Pesanan yang menunggu pembayaran juga menahan slot.</p>
          <p>Batas bersamaan juga berlaku untuk pembeli lama. Model dan durasi berlaku untuk aktivasi baru.</p>
        </div> : <Field label="Paket Promo">
          <div className="flex items-center gap-2 h-[34px]">
            <Toggle checked={form.isPromo} onChange={(v) => set("isPromo", v)} label="Paket promo" />
            <span className="text-xs text-neutral-400">{form.isPromo ? "Promo (tidak bisa diperpanjang)" : "Reguler"}</span>
          </div>
        </Field>}
        {!unlimited && <Field label="Khusus agentic coding">
          <div className="flex items-center gap-2 min-h-[34px]">
            <Toggle checked={form.agentic} onChange={(v) => set("agentic", v)} label="Khusus agentic coding" />
            <span className="text-xs text-neutral-400">{form.agentic ? "Pembeli harus setuju aturan cache hit" : "Bebas dipakai"}</span>
          </div>
        </Field>}
        {isCreate && (
          <Field label="Status">
            <div className="flex items-center gap-2 h-[34px]">
              <Toggle
                checked={form.isActive}
                onChange={(v) => set("isActive", v)}
                label="Aktif"
              />
              <span className="text-xs text-neutral-400">
                {form.isActive ? "Aktif" : "Nonaktif"}
              </span>
            </div>
          </Field>
        )}
      </div>

      {pass && (
        <p className="text-xs text-neutral-400">
          Batas bersamaan dihitung per API key Token Pass dan tidak memakai batas umum per akun. Mengubah angkanya juga
          berlaku untuk pembeli lama. Kuota dan durasi berlaku untuk pembelian baru dan perpanjangan, daftar model hanya
          untuk pembelian baru.
        </p>
      )}

      <Field label="Deskripsi (opsional)">
        <textarea
          value={form.description}
          onChange={(e) => set("description", e.target.value)}
          rows={2}
          className={inputClass + " resize-none"}
          placeholder="Deskripsi singkat yang ditampilkan di halaman harga"
        />
      </Field>

      {unlimited || pass ? (
        <fieldset className="space-y-2">
          <legend className="text-xs text-neutral-300">Model {pass ? "Token Pass" : "plan"} · pilih minimal satu</legend>
          {availableModels.length === 0 && <p className="text-xs text-amber-300">Aktifkan model paket dahulu di menu Model.</p>}
          <div className="grid gap-2 sm:grid-cols-2">
            {Array.from(new Set([...availableModels, ...selected])).map(id => (
              <label key={id} className="flex items-center gap-2 rounded-lg border border-white/10 p-2 text-xs break-all">
                <input type="checkbox" checked={selected.includes(id)}
                  onChange={e => set("allowedModels", (e.target.checked ? [...selected, id] : selected.filter(v => v !== id)).join(", "))} />
                {id}{!availableModels.includes(id) && " (nonaktif)"}
              </label>
            ))}
          </div>
        </fieldset>
      ) : <Field label="Model Khusus (opsional — pisahkan dengan koma; kosong = semua model paket)">
        <input
          type="text"
          value={form.allowedModels}
          onChange={(e) => set("allowedModels", e.target.value)}
          className={inputClass}
          placeholder="contoh: deepseek-v4-flash-0731"
        />
        {availableModels.length > 0 && (
          <p className="text-[10px] text-neutral-600 mt-1">
            Model paket tersedia: {availableModels.join(", ")}
          </p>
        )}
      </Field>}

      <div className="flex flex-wrap items-center gap-3 pt-1 border-t border-neutral-800">
        <button
          onClick={save}
          disabled={saving}
          className="bg-neutral-100 text-neutral-900 px-4 py-1.5 rounded-md text-xs font-medium hover:bg-neutral-300 disabled:opacity-50 transition"
        >
          {saving ? "Menyimpan..." : isCreate ? "Buat Paket" : "Simpan Perubahan"}
        </button>
        {isCreate && onClose && (
          <button
            onClick={onClose}
            disabled={saving}
            className="border border-neutral-700 text-neutral-300 px-4 py-1.5 rounded-md text-xs hover:bg-neutral-800 disabled:opacity-50 transition"
          >
            Batal
          </button>
        )}
        {!isCreate && (
          <button
            onClick={handleDelete}
            disabled={deleting}
            className="ml-auto border border-red-800 text-red-400 px-3 py-1.5 rounded-md text-xs hover:bg-red-950/50 disabled:opacity-50 transition"
          >
            {deleting ? "Menghapus..." : "Hapus Paket"}
          </button>
        )}
        {msg && <span className="text-xs text-green-400">{msg}</span>}
        {error && <span className="text-xs text-red-400">{error}</span>}
      </div>
    </div>
  );
}
