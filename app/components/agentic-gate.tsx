"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "@/i18n/navigation";

const EXAMPLE_CACHE_HIT = 90.7;

function Rules({ title, allowed, items }: { title: string; allowed: boolean; items: [string, string][] }) {
  return (
    <div>
      <h3 className="mb-3 text-[13px] font-medium text-[#b4b4bd]">{title}</h3>
      <ul className="space-y-3 md:space-y-4">
        {items.map(([name, hint]) => (
          <li key={name} className="flex items-start gap-2.5 md:gap-3">
            <span className={`grid size-7 shrink-0 place-items-center rounded-[9px] ${allowed ? "bg-[#1d3a33] text-[#62debc]" : "bg-[#43271f] text-[#ff9a6e]"}`}>
              <svg className="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d={allowed ? "m5 12.5 4.5 4.5L19 7.5" : "M7 7l10 10M17 7 7 17"} />
              </svg>
            </span>
            <span className="min-w-0">
              <span className="block text-[15px] leading-tight font-semibold">{name}</span>
              <span className="mt-0.5 block text-[13px] leading-snug text-balance text-[#b4b4bd]">{hint}</span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function AdminView({ className }: { className: string }) {
  const t = useTranslations("AgenticGate");
  const percent = EXAMPLE_CACHE_HIT.toLocaleString(useLocale()) + "%";
  return (
    <section className={`rounded-[14px] bg-[#24121f] p-4 text-sm text-[#fff4ea] ${className}`}>
      <h3 className="font-semibold">{t("seen")}</h3>
      <dl className="mt-3 grid grid-cols-[1fr_auto] items-center gap-x-4 [&_dd]:text-right [&_dd]:font-semibold [&_dt]:text-[#d9bfcb]">
        <dt>Coding agent</dt><dd>OpenCode</dd>
        <dt className="mt-2.5">{t("cacheHit")}</dt><dd className="mt-2.5 text-[#62debc]">{percent}</dd>
        <dd aria-hidden className="col-span-2 mt-1.5 h-[7px] overflow-hidden rounded bg-[#4c3142]">
          <span className="block h-full rounded bg-[#62debc]" style={{ width: `${EXAMPLE_CACHE_HIT}%` }} />
        </dd>
        <dt className="mt-3 self-start">{t("content")}</dt>
        <dd className="mt-3">
          <span aria-hidden className="flex h-5 items-center justify-end gap-1">
            {["w-[34px]", "w-[18px]", "w-[42px]"].map((width) => <span key={width} className={`h-[9px] rounded-[3px] bg-[#a98a9c] ${width}`} />)}
          </span>
          <span className="mt-1 flex items-center justify-end gap-1.5 text-[13px] text-[#ffcfac]">
            <svg className="size-[15px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <rect x="5" y="11" width="14" height="9" rx="2.5" /><path d="M8 11V8a4 4 0 0 1 8 0v3" />
            </svg>
            {t("unreadable")}
          </span>
        </dd>
      </dl>
      <p className="mt-3 text-xs leading-normal text-[#c9afbc]">{t("technical")}</p>
    </section>
  );
}

/**
 * Persetujuan sebelum membayar paket khusus agentic coding. Dipasang di halaman
 * checkout supaya muncul dari semua tombol beli dan perpanjang.
 */
export function AgenticGate({ back }: { back: string }) {
  const t = useTranslations("AgenticGate");
  const router = useRouter();
  const titleId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const [agreed, setAgreed] = useState(false);

  useEffect(() => {
    const element = dialog.current;
    if (!element || element.open) return;
    element.showModal();
    // Tanpa ini fokus lompat ke kotak centang dan aturannya tergulung di HP.
    title.current?.focus();
    return () => element.close();
  }, []);

  const button = "min-h-[50px] cursor-pointer rounded-xl px-4 text-[15px] font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white";

  return (
    <dialog
      ref={dialog} aria-labelledby={titleId}
      // Tombol Esc sama dengan Batal: pembayaran tidak boleh terbuka tanpa persetujuan.
      onCancel={(event) => { event.preventDefault(); router.replace(back); }}
      onKeyDown={(event) => { if (event.key === "Escape") { event.preventDefault(); router.replace(back); } }}
      className="fixed inset-x-0 top-auto bottom-0 m-0 max-h-[96dvh] w-full max-w-none overflow-x-hidden overflow-y-auto overscroll-contain rounded-t-3xl bg-[#1c1b1e] p-0 text-left text-sm tracking-[-0.015em] text-[#f7f7f8] ring-1 ring-white/10 backdrop:bg-black/75 md:inset-0 md:m-auto md:h-fit md:max-h-[94dvh] md:w-[min(940px,94vw)] md:rounded-3xl"
    >
      <div className="md:grid md:grid-cols-[350px_minmax(0,1fr)]">
        <div className="bg-[#ffcfac] bg-[url('/package-sunset.webp')] bg-cover bg-[center_14%] px-5 pt-[18px] pb-12 md:flex md:flex-col md:justify-between md:gap-6 md:bg-[92%_center] md:pt-7 md:pb-5">
          <h2 ref={title} id={titleId} tabIndex={-1}
            className="text-[29px] leading-none font-bold tracking-[-0.06em] text-[#3c1e16] outline-none md:mx-2 md:text-[44px]">{t("title")}</h2>
          <AdminView className="hidden md:block" />
        </div>
        <div className="flex flex-col gap-4 px-5 pt-[18px] pb-[max(1.25rem,env(safe-area-inset-bottom))] md:justify-between md:gap-[22px] md:px-8 md:pt-[30px] md:pb-7">
          <p className="text-[15px] leading-normal font-medium md:hidden">{t("introShort")}</p>
          <p className="hidden text-xl leading-snug font-medium tracking-[-0.035em] text-balance md:block">{t("intro")}</p>
          <div className="grid grid-cols-2 gap-4 md:gap-7">
            <Rules allowed title={t("allowed")} items={[[t("agent"), t("agentHint")], [t("tools"), t("toolsHint")]]} />
            <Rules allowed={false} title={t("denied")} items={[[t("bulk"), t("bulkHint")], [t("fresh"), t("freshHint")]]} />
          </div>
          <AdminView className="md:hidden" />
          <div className="md:border-t-[1px] md:border-white/10 md:pt-[18px]">
            <h3 className="text-[15px] font-semibold">{t("lowTitle")}</h3>
            <p className="mt-1 leading-normal text-[#c5c5cd]">{t("lowBody")}</p>
          </div>
          <div className="space-y-3">
            <label className={`flex cursor-pointer items-center gap-3 rounded-xl px-4 py-3.5 leading-snug font-medium ring-1 ring-inset transition-colors ${agreed ? "bg-[#2d231f] ring-[#ffb17d]" : "bg-[#262529] ring-[#45444b] hover:ring-zinc-500"}`}>
              <input type="checkbox" checked={agreed} onChange={(event) => setAgreed(event.target.checked)}
                className="size-5 shrink-0 cursor-pointer accent-[#ffb380]" />
              {t("agree")}
            </label>
            <div className="flex gap-2.5">
              <button type="button" onClick={() => router.replace(back)} className={`${button} bg-[#323136] hover:bg-[#3d3c42] md:px-[22px]`}>{t("cancel")}</button>
              <button type="button" disabled={!agreed} onClick={() => dialog.current?.close()}
                className={`${button} flex-1 bg-[#ffb380] text-[#241307] hover:brightness-110 disabled:cursor-default disabled:bg-[#3a3532] disabled:text-[#b3a8a1] disabled:hover:brightness-100`}>
                {t(agreed ? "go" : "locked")}
              </button>
            </div>
          </div>
        </div>
      </div>
    </dialog>
  );
}
