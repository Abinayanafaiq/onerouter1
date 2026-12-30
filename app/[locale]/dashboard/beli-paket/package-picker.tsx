"use client";

import { useId, useRef, useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { PackageBrandIcon } from "@/app/components/package-brand-icon";
import { PassArt } from "@/app/components/pass-art";

export type PackageChoice = {
  id: string;
  name: string;
  quota: string;
  price: string;
  toks: string;
  unit: string;
  unitPrice: string;
  period: string;
  stock: number;
  stockLabel: string;
  stockLeft: string;
  lowestUnit: boolean;
  promo: boolean;
  features: string[];
  /** Batas request bersamaan Token Pass. 0 = paket biasa. */
  concurrency: number;
  /** Hanya untuk agentic coding; aturannya disetujui di halaman checkout. */
  agentic: boolean;
};

export type PackageModelGroup = {
  key: string;
  title: string;
  modelIds: string[];
  brand: string | null;
  from: string;
  options: PackageChoice[];
};

type Category = { key: string; title: string; models: PackageModelGroup[]; policy?: ReactNode };

function ModelList({ models, current, onPick }: {
  models: PackageModelGroup[];
  current: string;
  onPick: (model: PackageModelGroup) => void;
}) {
  const t = useTranslations("BuyPackage");
  return (
    <div className="space-y-1">
      {models.map((model) => (
        <button
          key={model.key} type="button" aria-pressed={model.key === current}
          title={model.modelIds.join(", ") || undefined}
          onClick={() => onPick(model)}
          className={`block min-h-14 w-full cursor-pointer rounded-xl px-3 py-2 text-left transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#ffb380] ${model.key === current
            ? "bg-[#2d231f] text-[#ffc198]" : "text-[#f7f7f8] hover:bg-white/5"}`}
        >
          <span className="block text-sm font-semibold [overflow-wrap:anywhere]">{model.title}</span>
          <span className="block text-[13px] text-[#a8a8b2]">{t("from", { price: model.from })}</span>
        </button>
      ))}
    </div>
  );
}

function PackageDetails({ model, option }: { model: PackageModelGroup; option: PackageChoice }) {
  const t = useTranslations("BuyPackage");
  return (
    <>
      {option.name && <p className="font-medium [overflow-wrap:anywhere]">{option.name}</p>}
      <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2.5 [&_dd]:text-right [&_dd]:font-medium [&_dt]:text-[#adadb5]">
        <dt>{t("activePeriod")}</dt><dd>{option.period}</dd>
        {option.unitPrice && <><dt>{t("unitLabel")}</dt><dd>{option.unitPrice}</dd></>}
        <dt>{t("stock")}</dt><dd className={option.stock <= 5 ? "text-amber-200" : undefined}>{option.stockLabel}</dd>
        {option.agentic && <><dt>{t("usageLabel")}</dt><dd className="text-[#62debc]">{t("usageAgentic")}</dd></>}
        {model.modelIds.length > 0 && (
          <><dt>{t("modelId")}</dt><dd className="font-mono text-xs leading-5 [overflow-wrap:anywhere]">{model.modelIds.join(", ")}</dd></>
        )}
      </dl>
      {option.features.length > 0 && (
        <ul className="space-y-1 text-[13px] text-[#c5c5cd]">
          {option.features.map((feature) => <li key={feature}>{feature}</li>)}
        </ul>
      )}
      {option.promo && <p className="text-xs leading-relaxed text-rose-200">{t("promoNoRenew")}</p>}
    </>
  );
}

/** Kategori yang isinya hanya satu paket: tidak ada yang dipilih, jadi tanpa kolom Model dan Kuota. */
function SinglePackage({ model, option, buyLink }: {
  model: PackageModelGroup;
  option: PackageChoice;
  buyLink: ReactNode;
}) {
  const t = useTranslations("BuyPackage");
  return (
    <section
      aria-label={t("summary")}
      className="grid overflow-hidden rounded-[18px] bg-[#1f1e20] ring-1 ring-white/10 @min-[860px]:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] @min-[860px]:rounded-[20px]"
    >
      {option.concurrency > 0 ? (
        <div className="flex min-w-0 flex-col justify-between gap-6 bg-[#2b1230] py-5 @min-[860px]:min-h-[430px] @min-[860px]:py-8">
          <div className="px-5 @min-[860px]:px-9">
            <p className="text-[42px] leading-none font-bold tracking-[-0.06em] [overflow-wrap:anywhere] @min-[860px]:text-[64px]">{option.quota}</p>
            <p className="mt-3 text-base leading-snug font-semibold text-[#f3cfc4] [overflow-wrap:anywhere] @min-[860px]:text-xl">{model.title}</p>
          </div>
          <PassArt count={option.concurrency} label={t("passConcurrent", { count: option.concurrency })} className="h-28 @min-[860px]:h-44" inset="px-5 @min-[860px]:px-9" />
        </div>
      ) : <div className="flex min-h-[268px] min-w-0 flex-col justify-between gap-8 bg-[#ffcfac] bg-[url('/package-sunset.webp')] bg-cover bg-center px-5 py-4.5 @min-[860px]:min-h-[430px] @min-[860px]:px-9 @min-[860px]:py-8">
        <p className="max-w-[5.6em] text-[66px] leading-[0.94] font-bold tracking-[-0.065em] text-[#3c1e16] [overflow-wrap:anywhere] @min-[860px]:text-[92px]">{option.quota}</p>
        <div className="text-white">
          <p className="text-base leading-snug font-semibold tracking-[-0.03em] [overflow-wrap:anywhere] @min-[860px]:text-xl">{model.title}</p>
          <p className="text-[13px] @min-[860px]:text-sm">{t("quotaHint")}</p>
        </div>
      </div>}
      <div className="flex min-w-0 flex-col gap-5 p-5 text-sm @min-[860px]:p-8">
        <div className="hidden space-y-5 @min-[860px]:block">
          <div>
            <p className="text-[56px] leading-none font-semibold tracking-[-0.06em]">{option.price}</p>
            {option.toks && <p className="mt-2 text-[15px] text-[#b6b6bf]">{option.toks}</p>}
          </div>
          {buyLink}
        </div>
        <PackageDetails model={model} option={option} />
        <p className="mt-auto text-[13px] text-[#adadb5]">{t("balanceNote")}</p>
      </div>
    </section>
  );
}

export default function PackagePicker({ categories }: { categories: Category[] }) {
  const t = useTranslations("BuyPackage");
  const group = useId();
  const sheetTitle = useId();
  const sheet = useRef<HTMLDialogElement>(null);
  const [choice, setChoice] = useState({ category: "", model: "", option: "" });

  // Pilihan yang sudah tidak dijual jatuh kembali ke yang pertama (termurah).
  const category = categories.find((item) => item.key === choice.category) ?? categories[0];
  const model = category.models.find((item) => item.key === choice.model) ?? category.models[0];
  const selected = model.options.find((item) => item.id === choice.option) ?? model.options[0];

  const pickModel = (next: PackageModelGroup) => {
    setChoice({ category: category.key, model: next.key, option: "" });
    sheet.current?.close();
  };
  const buyLabel = `${t("buy")}: ${model.title}, ${selected.quota}, ${selected.price}`;
  const oneModel = category.models.length === 1;
  const buyClass = "flex min-h-12 items-center justify-center rounded-[10px] bg-[#ffb380] px-5 text-[15px] font-semibold text-[#241307] transition hover:brightness-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white";
  const buyLink = (
    <Link href={`/checkout/${selected.id}`} aria-label={buyLabel} className={buyClass}>{t("buy")}</Link>
  );

  return (
    <div className="@container">
      {categories.length > 1 && (
        <div role="group" aria-label={t("chooseCategory")}
          className="-mx-4 mb-4 flex gap-2 overflow-x-auto px-4 py-0.5 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:px-0 @min-[860px]:mb-5">
          {categories.map((item) => (
            <button
              key={item.key} type="button" aria-pressed={item.key === category.key}
              onClick={() => setChoice({ category: item.key, model: "", option: "" })}
              className={`inline-flex min-h-11 shrink-0 cursor-pointer items-center gap-2 rounded-xl px-4 text-sm font-semibold ring-1 ring-inset transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#ffb380] ${item.key === category.key
                ? "bg-[#ffb380]/10 text-[#ffb380] ring-[#ffb380]/50"
                : "bg-white/[0.03] text-zinc-400 ring-white/10 hover:text-foreground hover:ring-white/25"}`}
            >
              <PackageBrandIcon group={item.key} />
              {item.title}
            </button>
          ))}
        </div>
      )}

      {oneModel && model.options.length === 1 ? (
        <SinglePackage model={model} option={selected} buyLink={buyLink} />
      ) : (
        <div className={`grid gap-5 @min-[860px]:gap-0 @min-[860px]:overflow-hidden @min-[860px]:rounded-[20px] @min-[860px]:bg-[#18181b] @min-[860px]:ring-1 @min-[860px]:ring-white/10 ${oneModel
          ? "@min-[860px]:grid-cols-[minmax(0,1.45fr)_minmax(0,1.2fr)]"
          : "@min-[860px]:grid-cols-[minmax(0,1fr)_minmax(0,1.45fr)_minmax(0,1.2fr)]"}`}>
          <section aria-label={t("modelHeading")} className={`min-w-0 @min-[860px]:bg-[#131315] @min-[860px]:px-3.5 @min-[860px]:py-5 ${oneModel ? "@min-[860px]:hidden" : ""}`}>
            <h2 className="mx-2.5 mb-3 hidden text-[17px] font-semibold tracking-[-0.03em] @min-[860px]:block">{t("modelHeading")}</h2>
            <div className="hidden max-h-[480px] overflow-y-auto @min-[860px]:block">
              <ModelList models={category.models} current={model.key} onPick={pickModel} />
            </div>
            <button
              type="button" aria-haspopup="dialog" disabled={oneModel}
              onClick={() => sheet.current?.showModal()}
              className="flex min-h-[62px] w-full items-center gap-3 rounded-[14px] bg-[#18181b] px-3.5 ring-1 ring-inset ring-[#39393f] py-2.5 text-left enabled:cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#ffb380] @min-[860px]:hidden"
            >
              {model.brand && <PackageBrandIcon group={model.brand} className="size-6 shrink-0" />}
              <span className="min-w-0 flex-1">
                <span className="block text-base leading-snug font-semibold [overflow-wrap:anywhere]">{model.title}</span>
                <span className="block text-[13px] text-[#a8a8b2]">{t("modelCount", { count: category.models.length })}</span>
              </span>
              {!oneModel && (
                <svg className="size-5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <path d="m6 9 6 6 6-6" />
                </svg>
              )}
            </button>
          </section>

          <fieldset className="min-w-0 @min-[860px]:px-6 @min-[860px]:py-5">
            <legend className="float-left mb-3 text-[17px] font-semibold tracking-[-0.03em]">{t("quotaHeading")}</legend>
            <p className="mb-3 pt-0.5 text-right text-[13px] text-[#a8a8b2]">{t("quotaHint")}</p>
            <div className="clear-both grid grid-cols-2 gap-2 @min-[560px]:grid-cols-3 @min-[860px]:grid-cols-1">
              {model.options.map((option) => {
                const checked = option.id === selected.id;
                return (
                  <label
                    key={option.id}
                    className={`grid min-w-0 cursor-pointer content-start rounded-xl px-3.5 py-2.5 ring-1 ring-inset transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-[#ffb17d] @min-[860px]:min-h-[68px] @min-[860px]:grid-cols-[16px_minmax(0,1fr)_auto] @min-[860px]:content-center @min-[860px]:gap-x-3.5 @min-[860px]:px-4 ${checked
                      ? "bg-[#2d231f] ring-[#ffb17d]" : "bg-[#171719] ring-[#39393f] hover:ring-zinc-500"}`}
                  >
                    <input type="radio" name={group} value={option.id} checked={checked} className="sr-only"
                      onChange={() => setChoice({ category: category.key, model: model.key, option: option.id })} />
                    <span aria-hidden className={`hidden size-4 rounded-full @min-[860px]:row-span-2 @min-[860px]:block @min-[860px]:self-center ${checked
                      ? "ring-[5px] ring-inset ring-[#ffb17d]" : "ring-1 ring-inset ring-[#8b8b95]"}`} />
                    <span className="text-base leading-snug font-semibold [overflow-wrap:anywhere]">{option.quota}</span>
                    <span className="text-sm text-[#d4d4da] @min-[860px]:row-span-2 @min-[860px]:self-center @min-[860px]:text-base @min-[860px]:font-semibold @min-[860px]:text-[#f7f7f8]">{option.price}</span>
                    <span className="flex flex-wrap gap-x-2.5 text-xs leading-relaxed text-[#a8a8b2] @min-[860px]:col-start-2 @min-[860px]:text-[13px]">
                      <span className="whitespace-nowrap">{option.period}</span>
                      {option.concurrency > 0 && <span>{option.concurrency} {t("passConcurrent", { count: option.concurrency })}</span>}
                      {option.unit && <span className="hidden whitespace-nowrap @min-[860px]:inline">{option.unit}</span>}
                      {option.lowestUnit && <span className="font-semibold text-[#62debc]">{t("lowestUnit")}</span>}
                      {option.promo && <span className="font-semibold text-rose-300">{t("promoTag")}</span>}
                      {option.stock <= 5 && <span className="font-semibold text-amber-200">{option.stockLeft}</span>}
                    </span>
                  </label>
                );
              })}
            </div>
          </fieldset>

          <section aria-label={t("summary")} className="flex min-w-0 flex-col overflow-hidden rounded-[14px] bg-[#1f1e20] @min-[860px]:rounded-none">
            {selected.concurrency > 0 ? (
              <div className="bg-[#2b1230] pt-4 pb-5 @min-[860px]:pt-5">
                <p className="px-4 text-2xl leading-tight font-bold tracking-[-0.05em] [overflow-wrap:anywhere] @min-[860px]:px-6 @min-[860px]:text-[32px]">{selected.quota}</p>
                <p className="mt-1 mb-3 hidden px-6 text-sm font-semibold text-[#f3cfc4] [overflow-wrap:anywhere] @min-[860px]:block">{model.title}</p>
                <PassArt count={selected.concurrency} label={t("passConcurrent", { count: selected.concurrency })} className="h-24" inset="px-4 @min-[860px]:px-6" />
              </div>
            ) : <div className="min-h-[112px] bg-[#ffcfac] bg-[url('/package-sunset.webp')] bg-cover bg-center px-4 py-3.5 text-[#3c1e16] @min-[860px]:min-h-[176px] @min-[860px]:px-6 @min-[860px]:py-5">
              <p className="text-2xl leading-tight font-bold tracking-[-0.05em] [overflow-wrap:anywhere] @min-[860px]:text-[32px]">{selected.quota}</p>
              <p className="mt-1 hidden text-sm font-semibold [overflow-wrap:anywhere] @min-[860px]:block">{model.title}</p>
            </div>}
            <div className="flex flex-1 flex-col gap-4 px-4 py-4 text-sm @min-[860px]:px-6 @min-[860px]:py-5">
              <PackageDetails model={model} option={selected} />
              <div className="mt-auto hidden space-y-3.5 @min-[860px]:block">
                <div>
                  <p className="text-[34px] leading-tight font-semibold tracking-[-0.055em]">{selected.price}</p>
                  {selected.toks && <p className="text-[13px] text-[#b6b6bf]">{selected.toks}</p>}
                </div>
                {buyLink}
              </div>
              <p className="text-[13px] text-[#adadb5]">{t("balanceNote")}</p>
            </div>
          </section>
        </div>
      )}

      {category.policy && <div className="mt-4">{category.policy}</div>}

      {/* Di layar sempit, harga dan tombol beli selalu menempel di bawah layar. */}
      <div className="sticky bottom-0 z-20 -mx-4 mt-5 flex items-center gap-3 border-t-[1px] border-white/10 bg-[#1f1e20] px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:-mx-6 sm:px-6 @min-[860px]:hidden">
        <div className="min-w-0 flex-1" aria-live="polite" aria-atomic="true">
          <p className="text-2xl leading-tight font-semibold tracking-[-0.05em]">{selected.price}</p>
          <p className="text-xs text-[#b4b4bd]">{selected.toks || selected.unit || selected.period}</p>
        </div>
        {buyLink}
      </div>

      <dialog
        ref={sheet} aria-labelledby={sheetTitle}
        onClick={(event) => { if (event.target === event.currentTarget) event.currentTarget.close(); }}
        className="fixed inset-x-0 top-auto bottom-0 m-0 max-h-[80dvh] w-full max-w-none overflow-y-auto rounded-t-[20px] bg-[#1c1c1f] text-[#f7f7f8] backdrop:bg-black/60"
      >
        <div className="px-3 pt-4 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
          <div className="mb-2 flex items-center justify-between gap-3 pl-3">
            <h2 id={sheetTitle} className="text-[17px] font-semibold tracking-[-0.03em]">{t("chooseModel")}</h2>
            <button type="button" aria-label={t("close")} onClick={() => sheet.current?.close()}
              className="grid size-11 cursor-pointer place-items-center rounded-lg text-zinc-300 hover:bg-white/10">
              <svg className="size-5" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.6" aria-hidden>
                <path d="m6 6 12 12M18 6 6 18" />
              </svg>
            </button>
          </div>
          <ModelList models={category.models} current={model.key} onPick={pickModel} />
        </div>
      </dialog>
    </div>
  );
}
