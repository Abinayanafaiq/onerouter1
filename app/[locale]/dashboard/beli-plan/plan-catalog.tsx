"use client";

import { useId, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { brandGroupsOf, PackageBrandIcon } from "@/app/components/package-brand-icon";
import { CopyButton } from "@/app/components/model-controls";
import { PlanPicker } from "./plan-picker";
import { canBuyPlan, type PlanModel } from "./plan-options";

type CatalogModel = PlanModel & { title: string };

const rupiah = (price: number) => "Rp" + price.toLocaleString("id-ID");

function UnlimitedIcon({ className }: { className: string }) {
  return (
    <svg viewBox="0 0 30 18" className={className} fill="none" aria-hidden>
      <path d="M15 9C10 1 2 1 2 9s8 8 13 0 13-8 13 0-8 8-13 0Z" stroke="currentColor" strokeWidth="2.6" />
    </svg>
  );
}

function ModelIcon({ models, className }: { models: string[]; className: string }) {
  const brands = brandGroupsOf(models);
  return brands.length === 1
    ? <PackageBrandIcon group={brands[0]} className={className} />
    : <UnlimitedIcon className={className} />;
}

function ModelList({ models, current, onPick }: {
  models: CatalogModel[];
  current: string;
  onPick: (key: string) => void;
}) {
  const t = useTranslations("BuyPlan");
  return (
    <div className="space-y-1">
      {models.map(model => {
        const all = model.durations.flatMap(duration => duration.options);
        const open = all.filter(canBuyPlan);
        const from = Math.min(...(open.length ? open : all).map(option => option.price));
        const slots = open.reduce((sum, option) => sum + option.available, 0);
        return (
          <button
            key={model.key} type="button" aria-pressed={model.key === current} onClick={() => onPick(model.key)}
            className={`flex min-h-14 w-full cursor-pointer items-center gap-3 rounded-xl px-3 py-2 text-left transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#ffb17d] ${model.key === current
              ? "bg-[#2d231f] text-[#ffc198]" : "text-zinc-100 hover:bg-white/5"}`}
          >
            <ModelIcon models={model.models} className="size-5 shrink-0" />
            <span className="min-w-0">
              <span className="block text-sm leading-snug font-semibold tracking-tight [overflow-wrap:anywhere]">{model.title}</span>
              <span className="mt-0.5 flex flex-wrap gap-x-2 text-xs text-zinc-400">
                <span>{t("from", { price: rupiah(from) })}</span>
                <span className={slots ? "text-[#62debc]" : undefined}>{slots ? t("stock", { stock: slots }) : t("sold")}</span>
              </span>
            </span>
          </button>
        );
      })}
    </div>
  );
}

/** Satu kartu untuk model yang dipilih, supaya halaman tidak memanjang saat model bertambah. */
export function PlanCatalog({ models, copyLabel }: { models: CatalogModel[]; copyLabel: string }) {
  const t = useTranslations("BuyPlan");
  const group = useId();
  const sheetTitle = useId();
  const sheet = useRef<HTMLDialogElement>(null);
  const [choice, setChoice] = useState<{ model: string; days: number | null }>({ model: "", days: null });

  // Pilihan yang sudah tidak dijual jatuh kembali ke yang pertama masih bisa dibeli.
  const model = models.find(item => item.key === choice.model) ?? models[0];
  const duration = model.durations.find(item => item.days === choice.days)
    ?? model.durations.find(item => item.options.some(canBuyPlan))
    ?? model.durations[0];
  const many = models.length > 1;
  const brands = brandGroupsOf(model.models);
  const dayLabel = (days: number) => days === 1 ? t("oneDay") : t("days", { days });
  const pick = (key: string) => {
    setChoice({ model: key, days: null });
    sheet.current?.close();
  };

  return (
    <>
      {many && (
        <button
          type="button" aria-haspopup="dialog" onClick={() => sheet.current?.showModal()}
          className="mb-3 flex min-h-[62px] w-full cursor-pointer items-center gap-3 rounded-[14px] bg-[#1a1a1e] px-3.5 py-2.5 text-left ring-1 ring-inset ring-[#39393f] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#ffb17d] @min-[860px]:hidden"
        >
          <ModelIcon models={model.models} className="size-6 shrink-0" />
          <span className="min-w-0 flex-1">
            <span className="block text-base leading-snug font-semibold tracking-tight [overflow-wrap:anywhere]">{model.title}</span>
            <span className="block text-[13px] text-zinc-400">{t("modelsAvailable", { count: models.length })}</span>
          </span>
          <svg className="size-5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="m6 9 6 6 6-6" />
          </svg>
        </button>
      )}

      {/* overflow-clip, bukan hidden, agar baris harga di PlanPicker bisa menempel di bawah layar. */}
      <article className={`grid overflow-clip rounded-2xl bg-[#1a1a1e] ring-1 ring-white/10 @min-[740px]:rounded-[22px] ${many
        ? "@min-[740px]:grid-cols-[minmax(0,0.8fr)_minmax(365px,1fr)] @min-[860px]:grid-cols-[250px_minmax(0,0.75fr)_minmax(365px,1fr)]"
        : "@min-[740px]:grid-cols-[minmax(0,1.07fr)_minmax(365px,1fr)]"}`}>
        {many && (
          <div className="relative hidden min-h-[440px] bg-[#141416] @min-[860px]:block">
            {/* Tinggi kartu mengikuti pilihan kapasitas. Daftar yang lebih panjang digulir di dalam kolom ini. */}
            <div className="absolute inset-0 overflow-y-auto px-3 py-5">
              <h2 className="mx-3 mb-3 text-[17px] font-semibold tracking-[-0.03em]">{t("modelHeading")}</h2>
              <ModelList models={models} current={model.key} onPick={pick} />
            </div>
          </div>
        )}
        <div className={`relative isolate flex min-w-0 flex-col items-start justify-end bg-[url('/auth-panorama.webp')] bg-cover bg-[center_57%] p-5 text-white @min-[740px]:min-h-[400px] @min-[740px]:bg-center @min-[740px]:p-6 ${many ? "min-h-[150px]" : "min-h-[212px] @min-[940px]:p-8"}`}>
          <div className={`absolute inset-0 -z-10 ${many ? "bg-[linear-gradient(0deg,#101021ed_0%,#101021a6_60%,#10102180_100%)]" : "bg-[linear-gradient(0deg,#101021ed_0%,#10102199_56%,#10102100_99%)]"} @min-[740px]:bg-[linear-gradient(0deg,#101021ed_0%,#10102177_45%,#10102100_80%)]`} />
          <div className={`mb-3 flex-wrap gap-2 ${many ? "hidden @min-[740px]:flex" : "flex"}`} aria-hidden>
            {brands.length ? brands.map(brand => brand === "deepseek" ? (
              <img key={brand} src="/logos/deepseek-harness.svg" alt="" width="50" height="50" className="size-10 drop-shadow-lg @min-[740px]:size-12" />
            ) : <PackageBrandIcon key={brand} group={brand} className="size-10 brightness-0 invert @min-[740px]:size-12" />) : <UnlimitedIcon className="size-11" />}
          </div>
          <h2 className={`max-w-full text-2xl leading-[1.15] font-semibold tracking-[-0.045em] [overflow-wrap:anywhere] ${many ? "@min-[740px]:text-[26px]" : "@min-[740px]:text-[clamp(25px,3.35cqw,34px)]"}`}>{model.title}</h2>
          {model.models.map(id => (
            <div key={id} className="mt-1 flex max-w-full items-center gap-1 text-[#e0e0eb] [--muted-foreground:#e0e0eb]">
              <code className="text-[11px] tracking-tight [overflow-wrap:anywhere] @min-[420px]:text-xs">{id}</code>
              <CopyButton value={id} label={copyLabel} />
            </div>
          ))}
          <div className="mt-3 flex flex-wrap gap-x-4 gap-y-2 text-[13px] font-medium @min-[740px]:mt-5">
            <span className="flex items-center gap-1.5"><UnlimitedIcon className="size-5" />{t("unlimited")}</span>
            <span className="flex items-center gap-1.5">
              <svg className="size-[18px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden>
                <circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" />
              </svg>
              {dayLabel(duration.days)}
            </span>
          </div>
        </div>
        <PlanPicker key={`${model.key}:${duration.days}`} options={duration.options}>
          {model.durations.length > 1 && (
            <fieldset className="mb-6 min-w-0">
              <legend className="mb-3 text-xl font-semibold tracking-[-0.035em]">{t("period")}</legend>
              <div className="flex flex-wrap gap-2">
                {model.durations.map(({ days }) => (
                  <label key={days} className={`flex min-h-11 cursor-pointer items-center rounded-xl px-4 text-sm font-semibold ring-1 ring-inset transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-[#ffb17d] ${days === duration.days
                    ? "bg-[#2d231f] ring-[#ffb17d]" : "bg-[#171719] ring-[#39393f] hover:ring-zinc-500"}`}>
                    <input type="radio" name={group} value={days} checked={days === duration.days} className="sr-only"
                      onChange={() => setChoice({ model: model.key, days })} />
                    {dayLabel(days)}
                  </label>
                ))}
              </div>
            </fieldset>
          )}
        </PlanPicker>
      </article>

      {many && (
        <dialog
          ref={sheet} aria-labelledby={sheetTitle}
          onClick={event => { if (event.target === event.currentTarget) event.currentTarget.close(); }}
          className="fixed inset-x-0 top-auto bottom-0 m-0 max-h-[80dvh] w-full max-w-none overflow-y-auto rounded-t-[20px] bg-[#1c1c1f] text-zinc-100 backdrop:bg-black/60"
        >
          <div className="px-3 pt-4 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
            <div className="mb-2 flex items-center justify-between gap-3 pl-3">
              <h2 id={sheetTitle} className="text-[17px] font-semibold tracking-[-0.03em]">{t("chooseModel")}</h2>
              <button type="button" aria-label={t("showClose")} onClick={() => sheet.current?.close()}
                className="grid size-11 cursor-pointer place-items-center rounded-lg text-zinc-300 hover:bg-white/10">
                <svg className="size-5" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.6" aria-hidden>
                  <path d="m6 6 12 12M18 6 6 18" />
                </svg>
              </button>
            </div>
            <ModelList models={models} current={model.key} onPick={pick} />
          </div>
        </dialog>
      )}
    </>
  );
}
