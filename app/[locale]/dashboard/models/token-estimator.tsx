"use client";

import { useLocale, useTranslations } from "next-intl";
import { MIX, estimateModes, type EstimateMode } from "@/app/lib/token-estimate";

const PRESETS = [25_000, 50_000, 100_000];
const STEP = 1_000;

/** Batas kanan slider: minimal Rp100.000, ikut naik jika saldo lebih besar. */
export const sliderMax = (balance: number) =>
  Math.max(100_000, Math.ceil(balance / 50_000) * 50_000);

const pill = "min-h-11 rounded-xl border-[1.5px] border-[#10170a] px-4 text-sm font-semibold aria-pressed:bg-[#10170a] aria-pressed:text-accent";

/** Kotak "Rp50.000 dapat sampai 137 juta token" di atas daftar model. */
export function TokenEstimator({ amount, onAmount, mode, onMode, tokens, balance }: {
  amount: number;
  onAmount: (idr: number) => void;
  mode: EstimateMode;
  onMode: (mode: EstimateMode) => void;
  /** Jumlah token terbanyak, sudah diformat. */
  tokens: string;
  /** Saldo dalam rupiah, atau null jika terlalu kecil untuk dijadikan contoh. */
  balance: number | null;
}) {
  const t = useTranslations("DashModels");
  const locale = useLocale();
  const rupiah = (idr: number) => "Rp" + idr.toLocaleString(locale);
  const labels = { mix: t("estMix"), cache: t("estCache"), input: t("cardInput"), output: t("cardOutput") };
  const notes = {
    mix: t("estNoteMix", {
      input: MIX.inputTokens.toLocaleString(locale),
      cached: MIX.cachedShare.toLocaleString(locale, { style: "percent" }),
      output: MIX.outputTokens.toLocaleString(locale),
    }),
    cache: t("estNoteCache"),
    input: t("estNoteInput"),
    output: t("estNoteOutput"),
  };

  return (
    <section aria-labelledby="token-estimate"
      className="mt-6 rounded-[26px] bg-accent px-[18px] py-6 text-[#10170a] tabular-nums @min-[52rem]:px-[30px] [&_:focus-visible]:outline-[#10170a]!">
      <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-[18px]">
        <h2 id="token-estimate" className="flex-[1_1_290px] text-[clamp(28px,4.4cqw,50px)] leading-none font-semibold tracking-[-0.06em] text-balance">
          {t("estTitle", { amount: rupiah(amount), tokens, mode })}
        </h2>
        <div role="group" aria-label={t("estModeLabel")} className="flex min-w-0 flex-[0_1_316px] rounded-xl bg-[#10170a] p-[3px]">
          {estimateModes.map((key) => (
            <button key={key} type="button" aria-pressed={mode === key} onClick={() => onMode(key)}
              className="min-h-[42px] flex-auto rounded-[9px] px-[5px] text-[13px] font-semibold text-[#dfe6d3] hover:text-white focus-visible:outline-accent! aria-pressed:bg-accent aria-pressed:text-[#10170a]">
              {labels[key]}
            </button>
          ))}
        </div>
      </div>
      <label className="mt-5 block text-sm font-semibold">
        {t("estSlide")}
        <input type="range" min={STEP} max={sliderMax(balance ?? 0)} step={STEP} value={amount} aria-valuetext={rupiah(amount)}
          onChange={(event) => onAmount(Number(event.target.value))}
          className="mt-1 block h-8 w-full cursor-pointer accent-[#10170a]" />
      </label>
      <div className="mt-2 flex flex-wrap gap-2">
        {balance !== null && (
          <button type="button" aria-pressed={amount === balance} onClick={() => onAmount(balance)} className={pill}>
            {t("estBalance")}
          </button>
        )}
        {PRESETS.map((idr) => (
          <button key={idr} type="button" aria-pressed={amount === idr} onClick={() => onAmount(idr)} className={pill}>
            {rupiah(idr)}
          </button>
        ))}
      </div>
      <p className="mt-4 min-h-[2.9em] max-w-[760px] text-sm leading-[1.45] font-medium">{notes[mode]}</p>
    </section>
  );
}
