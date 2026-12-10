"use client";

import { useEffect, useState } from "react";
import type { LiveMetrics } from "@/app/lib/live-metrics";

const POLL_MS = 3000;

function fmt(n: number) {
  return Math.round(n).toLocaleString("id-ID");
}

export default function LiveMetricsPanel({ initial }: { initial: LiveMetrics }) {
  const [m, setM] = useState<LiveMetrics>(initial);
  const [stale, setStale] = useState(false);

  useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const tick = async () => {
      if (document.visibilityState === "visible") {
        try {
          const res = await fetch("/api/admin/live-metrics", { cache: "no-store" });
          const json = (await res.json()) as { success: boolean; metrics?: LiveMetrics };
          if (alive && json.success && json.metrics) {
            setM(json.metrics);
            setStale(false);
          } else if (alive) {
            setStale(true);
          }
        } catch {
          if (alive) setStale(true);
        }
      }
      if (alive) timer = setTimeout(tick, POLL_MS);
    };
    timer = setTimeout(tick, POLL_MS);
    return () => {
      alive = false;
      if (timer) clearTimeout(timer);
    };
  }, []);

  const cards = [
    {
      label: "Concurrent Aktif",
      value: fmt(m.concurrent),
      hint: `Puncak sejak restart: ${fmt(m.peakConcurrent)}`,
      accent: m.concurrent > 0 ? "text-orange-400" : "text-neutral-400",
    },
    {
      label: "RPM (60 dtk terakhir)",
      value: fmt(m.rpm),
      hint: `≈ ${(m.rpm / 60).toLocaleString("id-ID", { maximumFractionDigits: 2 })} req/detik`,
      accent: "text-sky-400",
    },
    {
      label: "TPM (60 dtk terakhir)",
      value: fmt(m.tpm),
      hint: `Input ${fmt(m.tpmInput)} · Output ${fmt(m.tpmOutput)}`,
      accent: "text-fuchsia-400",
    },
  ];

  return (
    <div>
      <div className="flex items-center justify-between mb-3">
        <h2 className="text-sm font-semibold text-neutral-300 uppercase tracking-wide flex items-center gap-2">
          <span className="relative flex h-2 w-2">
            {!stale && (
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-green-400 opacity-60" />
            )}
            <span className={`relative inline-flex rounded-full h-2 w-2 ${stale ? "bg-neutral-600" : "bg-green-500"}`} />
          </span>
          Live Traffic
        </h2>
        <span className="text-[11px] text-neutral-500">
          {stale ? "Gagal memperbarui" : `Diperbarui ${new Date(m.at).toLocaleTimeString("id-ID")}`}
        </span>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {cards.map((c) => (
          <div key={c.label} className="border border-neutral-800 rounded-lg p-4 bg-neutral-900">
            <div className="text-xs text-neutral-500">{c.label}</div>
            <div className={`text-2xl font-bold mt-1.5 tabular-nums ${c.accent}`}>{c.value}</div>
            <div className="text-[11px] text-neutral-500 mt-1">{c.hint}</div>
          </div>
        ))}
      </div>
      <p className="text-[11px] text-neutral-600 mt-2">
        Dihitung dari memori server sejak {new Date(m.since).toLocaleString("id-ID")} (reset saat restart). TPM
        dicatat saat request selesai ditagih.
      </p>
    </div>
  );
}
