"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { useRouter } from "@/i18n/navigation";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

/** Satu kotak per jam untuk plan pendek, per hari untuk plan panjang. */
function boxCount(total: number) {
  const hours = Math.max(1, Math.round(total / HOUR));
  if (hours <= 48) return hours;
  const days = Math.round(hours / 24);
  return days <= 31 ? days : 24;
}

/** Sisa masa aktif yang berjalan sendiri. Waktu awal dari server supaya jam perangkat tidak berpengaruh. */
export function PlanTime({ start, end, serverNow, until }: { start: number; end: number; serverNow: number; until: string }) {
  const t = useTranslations("BuyPlan");
  const router = useRouter();
  const [now, setNow] = useState(serverNow);
  const over = now >= end;

  useEffect(() => {
    if (over) return;
    const opened = Date.now();
    const timer = setInterval(() => setNow(serverNow + Date.now() - opened), 15_000);
    return () => clearInterval(timer);
  }, [serverNow, over]);

  useEffect(() => {
    if (over) router.refresh();
  }, [over, router]);

  const minutes = Math.ceil(Math.max(0, end - now) / MINUTE);
  const hours = Math.floor(minutes / 60);
  const left = over ? t("expired")
    : hours >= 48 ? t("leftDays", { days: Math.floor(hours / 24), hours: hours % 24 })
    : hours > 0 ? t("leftHours", { hours, minutes: minutes % 60 })
    : t("leftMinutes", { minutes });
  const total = Math.max(1, end - start);
  const progress = Math.min(1, Math.max(0, (now - start) / total));
  const boxes = boxCount(total);

  return (
    <div>
      <p className="text-[clamp(30px,11cqw,52px)] leading-none font-medium tracking-[-0.055em]">{left}</p>
      <p className="mt-2.5 text-sm leading-relaxed text-zinc-400">{t("leftUntil", { date: until })}</p>
      <div role="meter" aria-label={t("elapsed")} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress * 100)}
        className={`mt-4 flex h-[34px] ${boxes > 31 ? "gap-0.5" : "gap-1"}`}>
        {Array.from({ length: boxes }, (_, i) => (
          <span key={i} className="min-w-0 flex-1 overflow-hidden rounded-[3px] bg-[#303037]">
            <span className="block h-full bg-[#ffb380]" style={{ width: `${Math.min(1, Math.max(0, progress * boxes - i)) * 100}%` }} />
          </span>
        ))}
      </div>
    </div>
  );
}
