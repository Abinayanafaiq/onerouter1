"use client";

import { useId, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { CARD_HEIGHT, CARD_WIDTH, drawUsageCard } from "./usage-card";

const SITE = "https://9inference.cloud";

/**
 * Tombol dan jendela untuk membagikan pemakaian plan Unlimited sebagai gambar.
 * Gambar dibuat di browser pembeli; tidak ada yang dikirim ke server.
 */
export function ShowUsage({ tokens, price, hours, model, compact = false }: {
  tokens: number;
  /** Harga yang dibayar dalam rupiah, 0 untuk plan yang diberikan admin. */
  price: number;
  hours: number;
  model: string;
  compact?: boolean;
}) {
  const t = useTranslations("BuyPlan");
  const locale = useLocale();
  const titleId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [canShare, setCanShare] = useState(false);
  const [failed, setFailed] = useState(false);

  const rupiah = (n: number) => "Rp" + Math.round(n).toLocaleString("id-ID");
  const millions = tokens / 1_000_000;
  const short = millions >= 1_000
    ? t("cardBillion", { value: (millions / 1_000).toLocaleString(locale, { maximumFractionDigits: 1 }) })
    : t("cardMillion", { value: millions.toLocaleString(locale, { maximumFractionDigits: 1 }) });
  const period = hours <= 48 ? t("cardHours", { count: hours }) : t("cardDays", { count: Math.round(hours / 24) });
  const caption = price > 0
    ? t("cardCaption", { tokens: short, period, price: rupiah(price) })
    : t("cardCaptionFree", { tokens: short, period });
  const threads = "https://www.threads.com/intent/post?" + new URLSearchParams({ text: caption, url: SITE });

  async function open() {
    dialog.current?.showModal();
    if (!canvas.current || file) return;
    setFailed(false);
    try {
      await drawUsageCard(canvas.current, {
        count: tokens.toLocaleString(locale),
        period: t("cardPeriod", { period }),
        price: price > 0 ? rupiah(price) : t("title"),
        rate: price > 0 ? t("cardRate", { price: rupiah(price / millions) }) : null,
        model,
      }, getComputedStyle(document.body).fontFamily);
      const blob = await new Promise<Blob | null>((done) => canvas.current?.toBlob(done, "image/png"));
      if (!blob) throw new Error("Gambar kosong");
      const image = new File([blob], `9inference-${Math.floor(millions)}-juta-token.png`, { type: "image/png" });
      setFile(image);
      setCanShare(!!navigator.canShare?.({ files: [image] }));
    } catch (e) {
      console.error("[ShowUsage]", e);
      setFailed(true);
    }
  }

  function download() {
    if (!file) return;
    const url = URL.createObjectURL(file);
    const link = document.createElement("a");
    link.href = url;
    link.download = file.name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }

  async function share() {
    if (!file) return;
    try {
      await navigator.share({ files: [file], text: `${caption} ${SITE}` });
    } catch (e) {
      // AbortError: pengguna menutup menu bagikan.
      if (!(e instanceof DOMException && e.name === "AbortError")) download();
    }
  }

  const button = "inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold transition-colors disabled:cursor-default disabled:opacity-50";
  const main = `${button} bg-[#ffb380] text-[#251509] hover:bg-[#ffc49b]`;
  const other = `${button} bg-white/10 text-zinc-100 hover:bg-white/15`;

  return (
    <>
      <button type="button" aria-haspopup="dialog" onClick={open} className={compact ? `${button} -my-2 px-3 text-[#ffb380] hover:bg-white/5` : main}>
        <ShareIcon />{t("show")}
      </button>
      <dialog ref={dialog} aria-labelledby={titleId}
        onClick={(e) => { if (e.target === e.currentTarget) dialog.current?.close(); }}
        className="fixed inset-0 m-auto max-h-[94dvh] w-[min(420px,94vw)] overflow-y-auto rounded-[20px] border border-zinc-700 bg-[#19191c] p-0 text-left text-zinc-100 shadow-2xl backdrop:bg-black/70 backdrop:backdrop-blur-sm">
        <div className="p-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 id={titleId} className="text-lg font-semibold tracking-tight">{t("showTitle")}</h2>
              <p className="mt-1 text-[13px] leading-relaxed text-zinc-400">{t("showPrivacy")}</p>
            </div>
            <button type="button" aria-label={t("showClose")} onClick={() => dialog.current?.close()}
              className="-mt-1 -mr-1 grid size-10 shrink-0 cursor-pointer place-items-center rounded-lg text-zinc-300 hover:bg-white/10">
              <svg className="size-5" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.6" aria-hidden><path d="m6 6 12 12M18 6 6 18" /></svg>
            </button>
          </div>
          <canvas ref={canvas} width={CARD_WIDTH} height={CARD_HEIGHT} role="img" aria-label={`${caption} ${model}`}
            className="mx-auto mt-4 block h-auto w-full max-w-[max(240px,46dvh)] rounded-xl bg-[#08090d]" />
          {failed && <p role="alert" className="mt-3 text-sm text-rose-300">{t("showError")}</p>}
          <div className={`mt-4 grid gap-2.5 ${canShare ? "grid-cols-2" : ""}`}>
            {canShare && <button type="button" onClick={share} className={main}><ShareIcon />{t("showShare")}</button>}
            <button type="button" disabled={!file} onClick={download} className={canShare ? other : main}>{t("showDownload")}</button>
          </div>
          <a href={threads} target="_blank" rel="noopener noreferrer" className={`${other} mt-2.5 w-full`}>{t("showThreads")}</a>
          <p className="mt-2.5 text-center text-xs leading-relaxed text-zinc-400">{t("showThreadsHint")}</p>
        </div>
      </dialog>
    </>
  );
}

function ShareIcon() {
  return (
    <svg className="size-[18px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M12 15V4M7.5 8 12 3.5 16.5 8M5 13v6.5h14V13" />
    </svg>
  );
}
