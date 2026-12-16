"use client";

import { useCallback, useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { TOKS_LABEL } from "@/app/lib/constants";

/** Fire this on the window to make every CreditBadge refetch immediately. */
export const WALLET_REFRESH_EVENT = "wallet:refresh";

export function triggerWalletRefresh() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(WALLET_REFRESH_EVENT));
  }
}

type Summary = {
  balanceToks: number;
  balance: number;
};

export function CreditBadge({ initialToks }: { initialToks: number }) {
  const t = useTranslations("CreditBadge");
  const locale = useLocale();
  const [toks, setToks] = useState(initialToks);
  const [loading, setLoading] = useState(false);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/wallet/summary?lite=1", { cache: "no-store" });
      if (res.ok) {
        const data = (await res.json()) as { success: boolean; summary?: Summary };
        if (data.success && data.summary) {
          setToks(data.summary.balanceToks);
        }
      }
    } catch {
      // ignore transient errors
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    // Don't refetch immediately on mount — the server already passed in
    // initialToks via the layout. Wait a short beat so we don't pile onto the
    // same connection pool window as the layout/page render.
    const mountTimer = setTimeout(refresh, 1500);
    const onEvent = () => refresh();
    window.addEventListener(WALLET_REFRESH_EVENT, onEvent);
    window.addEventListener("focus", onEvent);
    // Tab di background tidak perlu polling; focus memicu refresh saat kembali.
    const interval = setInterval(() => {
      if (!document.hidden) refresh();
    }, 60000);
    return () => {
      clearTimeout(mountTimer);
      window.removeEventListener(WALLET_REFRESH_EVENT, onEvent);
      window.removeEventListener("focus", onEvent);
      clearInterval(interval);
    };
  }, [refresh]);

  const isEmpty = toks <= 0;

  return (
    <Link
      href="/dashboard/wallet"
      className={`focus-ring flex min-h-10 items-center gap-1.5 rounded-md font-sans transition-colors ${
        isEmpty ? "text-red-300 hover:text-red-200" : "text-white hover:text-[#ffae77]"
      }`}
      title={t("title")}
      aria-busy={loading}
    >
      <svg
        viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6"
        aria-hidden="true"
        className={`mr-0.5 hidden size-[18px] sm:block ${isEmpty ? "text-red-300" : "text-[#ffae77]"} ${loading ? "motion-safe:animate-pulse" : ""}`}
      >
        <ellipse cx="12" cy="5.4" rx="8.6" ry="3.2" />
        <path d="M3.4 5.4v13c0 4.6 17.2 4.6 17.2 0v-13M3.4 12c0 4.5 17.2 4.5 17.2 0" />
      </svg>
      <span className="text-sm font-semibold tracking-[-0.025em] tabular-nums sm:text-base">
        {toks.toLocaleString(locale, { minimumFractionDigits: 0, maximumFractionDigits: 2 })}
      </span>
      <span className="text-[11px] font-medium tracking-wide opacity-80 sm:text-xs">{TOKS_LABEL}</span>
    </Link>
  );
}
