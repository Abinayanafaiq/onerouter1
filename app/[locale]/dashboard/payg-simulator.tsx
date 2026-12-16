"use client";

import { useId, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { CopyButton, Icon, currencies, rates } from "@/app/components/model-controls";
import { brandGroupOf, PackageBrandIcon } from "@/app/components/package-brand-icon";
import { idrToToks, idrToUsd } from "@/app/lib/constants";
import type { ModelCardData } from "@/app/lib/model-card-data";
import { calculateCost } from "@/app/lib/payg";

type Currency = (typeof currencies)[number];
const fields = ["inputTokens", "cachedInputTokens", "outputTokens"] as const;

// Keep custom display names. Only prettify raw IDs for recognized model families.
function modelLabel(model: ModelCardData) {
  const name = model.name.trim();
  if (name === model.modelId) {
    const deepseek = name.match(/^deepseek-v([\d.]+)-flash(?:-(\d+))?(:fast)?$/i);
    if (deepseek) {
      return {
        title: `DeepSeek V${deepseek[1]} Flash`,
        variant: [deepseek[2], deepseek[3] && "Fast"].filter(Boolean).join(" "),
      };
    }
    const qwen = name.match(/^(?:qwen\/)?qwen([\d.]+)-(\d+)b(-abliterated)?$/i);
    if (qwen) {
      return { title: `Qwen${qwen[1]}-${qwen[2]}B`, variant: qwen[3] ? "Abliterated" : "" };
    }
  }
  return { title: name, variant: "" };
}

function formatPrice(rp: number, currency: Currency, locale: string, total = false) {
  const value = currency === "USD" ? idrToUsd(rp) : currency === "TOKS" ? idrToToks(rp) : rp;
  const prefix = currency === "IDR" ? "Rp" : currency === "USD" ? "$" : "";
  const suffix = total && currency === "TOKS" ? " TOKS" : "";
  const digits = currency === "IDR" ? 4 : currency === "TOKS" ? 7 : 8;
  const smallest = 10 ** -digits;
  const tiny = value > 0 && value < smallest;
  const formatted = (tiny ? smallest : value).toLocaleString(locale, {
    maximumFractionDigits: digits,
    ...(currency === "USD" && { maximumSignificantDigits: 4, roundingPriority: "lessPrecision" }),
  });
  return `${tiny ? "<" : ""}${prefix}${formatted}${suffix}`;
}

function ModelDetails({ model }: { model: ModelCardData }) {
  const t = useTranslations("DashModels");
  const { title, variant } = modelLabel(model);
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-x-3">
        <h3 className="font-semibold tracking-tight [overflow-wrap:anywhere]">
          {title === model.modelId ? model.provider : [title, variant].filter(Boolean).join(" ")}
        </h3>
        <div className="flex min-w-0 items-center">
          <code className="select-all text-[11px] text-stone-400 [overflow-wrap:anywhere]">{model.modelId}</code>
          <CopyButton key={model.id} label={`${t("cardCopyId")} ${model.modelId}`} value={model.modelId} />
        </div>
      </div>
      <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1.5 text-xs text-stone-300 [&>span]:inline-flex [&>span]:items-center [&>span]:gap-1.5 [&_svg]:size-3.5 [&_svg]:text-stone-400">
        {model.contextWindow && (
          <span><Icon name="context" /><span className="sr-only">{t("cardContext")}</span>{model.contextWindow}</span>
        )}
        {model.supportsText && <span><Icon name="chat" />{t("capChat")}</span>}
        {model.supportsImages && <span><Icon name="image" />{t("capVision")}</span>}
        {model.supportsStreaming && <span><Icon name="stream" />{t("capStreaming")}</span>}
      </div>
    </>
  );
}

export function PaygSimulator({ models }: { models: ModelCardData[] }) {
  const overview = useTranslations("Overview");
  const t = useTranslations("PaygSimulator");
  const catalog = useTranslations("DashModels");
  const locale = useLocale();
  const hintId = useId();
  const [selection, setSelection] = useState<string | null>(null);
  const [currency, setCurrency] = useState<Currency>("IDR");
  const [counts, setCounts] = useState({ inputTokens: "10000", cachedInputTokens: "5000", outputTokens: "1000" });
  const selected = models.find((model) => model.id === selection) ?? models[0];
  const invalid = fields.filter((key) => !/^\d+$/.test(counts[key]) || !Number.isSafeInteger(Number(counts[key])));
  const inputTokens = Number(counts.inputTokens);
  const cachedInputTokens = Number(counts.cachedInputTokens);
  const outputTokens = Number(counts.outputTokens);
  const error = invalid.length ? "invalid" : cachedInputTokens > inputTokens ? "excessCache" : null;
  const estimate = selected && !error
    ? calculateCost({ ...selected, inputTokens, cachedInputTokens, outputTokens }).totalCost
    : null;

  return (
    <section className="@container font-sans tabular-nums [&_button]:cursor-pointer [&_:focus-visible]:outline-2 [&_:focus-visible]:outline-offset-2 [&_:focus-visible]:outline-[#ffae77]">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight">{overview("modelsTitle")}</h2>
          {selected && (
            <p className="mt-1.5 text-xs text-stone-400 @lg:text-[13px]">
              {overview("modelsAvailable", { count: models.length })} · {catalog("cardPricing")}
            </p>
          )}
        </div>
        {selected && (
          <div role="group" aria-label={t("currency")} className="flex gap-0.5 rounded-lg border border-white/10 bg-[#171718] p-0.5">
            {currencies.map((unit) => (
              <button key={unit} type="button" aria-pressed={currency === unit} onClick={() => setCurrency(unit)}
                className="h-8 rounded-md px-3 text-xs font-medium text-stone-400 hover:text-white aria-pressed:bg-[#363535] aria-pressed:text-white">
                {unit}
              </button>
            ))}
          </div>
        )}
      </div>
      {!selected ? (
        <p className="rounded-2xl border border-white/10 p-8 text-center text-sm text-stone-400">{overview("noModels")}</p>
      ) : (
        <div className="grid overflow-hidden rounded-2xl border border-white/10 bg-[#151516] @min-[45rem]:grid-cols-[minmax(16rem,36%)_minmax(0,1fr)]">
          <div className="min-w-0 bg-[#111112] p-3 pt-5 @min-[45rem]:border-r @min-[45rem]:border-white/10">
            <h3 className="mb-3 px-1 font-semibold tracking-tight @min-[45rem]:px-3">{t("choose")}</h3>
            <div role="group" aria-label={t("choose")}
              className="flex gap-1.5 overflow-x-auto p-1 @min-[45rem]:max-h-80 @min-[45rem]:flex-col @min-[45rem]:overflow-y-auto">
              {models.map((model) => {
                const { title, variant } = modelLabel(model);
                const brand = brandGroupOf([model.provider, model.name, model.modelId].join(" "));
                const active = selected.id === model.id;
                return (
                  <button key={model.id} type="button" aria-pressed={active} title={model.modelId}
                    onClick={() => setSelection(model.id)}
                    className="flex min-w-[30%] flex-1 flex-col items-center gap-2 rounded-xl border-[1px] border-transparent px-1 py-3 text-xs transition-colors hover:bg-white/5 aria-pressed:border-[#ffb27b]/35 aria-pressed:bg-[#ffae77]/[0.07] @min-[45rem]:min-w-0 @min-[45rem]:flex-none @min-[45rem]:flex-row @min-[45rem]:gap-3 @min-[45rem]:px-3 @min-[45rem]:text-left @min-[45rem]:text-sm">
                    <span aria-hidden className={`grid size-8 shrink-0 place-items-center rounded-xl @min-[45rem]:size-9 ${
                      brand === "deepseek" ? "bg-blue-400/10" : brand === "qwen" ? "bg-violet-400/15" : "bg-white/5"
                    }`}>
                      {brand ? <PackageBrandIcon group={brand} className="size-[22px]" /> : model.provider.slice(0, 1)}
                    </span>
                    <span className="min-w-0 [overflow-wrap:anywhere]">
                      <span className="block font-semibold tracking-tight">{title}</span>
                      <span className="mt-1 block text-[11px] text-stone-400 @min-[45rem]:text-xs">{variant || model.provider}</span>
                    </span>
                    {active && <Icon name="down" className="ml-auto hidden size-4 shrink-0 -rotate-90 text-[#ffae77] @min-[45rem]:block" />}
                  </button>
                );
              })}
            </div>
          </div>
          <div className="min-w-0 p-4 @min-[45rem]:p-6">
            <ModelDetails model={selected} />
            <dl className="mt-5 grid grid-cols-3 gap-2 @lg:gap-3">
              {rates.map(([label, key]) => (
                <div key={key}>
                  <dt className="text-xs text-stone-400">{catalog(label)}</dt>
                  <dd className="mt-1.5 text-[13px] font-semibold tracking-tight [overflow-wrap:anywhere] @min-[21rem]:text-sm @lg:text-base">
                    {formatPrice(selected[key], currency, locale)}
                  </dd>
                </div>
              ))}
            </dl>
            <div className="mt-5 border-t border-white/10 pt-4">
              <h3 className="font-semibold tracking-tight">{t("title")}</h3>
              <div className="mt-3 grid grid-cols-3 gap-2 @lg:gap-3">
                {fields.map((key) => (
                  <label key={key} className="text-xs text-stone-300">
                    {t(key)}
                    <input type="text" inputMode="numeric" autoComplete="off"
                      value={counts[key]} onChange={(event) => setCounts({ ...counts, [key]: event.target.value })}
                      aria-invalid={invalid.includes(key) || (key === "cachedInputTokens" && error === "excessCache")}
                      aria-describedby={hintId}
                      className="mt-1.5 block h-10 w-full rounded-lg border-[1px] border-white/15 bg-[#0f0f10] px-2 text-base text-white tabular-nums aria-invalid:border-rose-400 @lg:px-3 @lg:text-sm"
                    />
                  </label>
                ))}
              </div>
              <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs text-stone-400">{t("estimate")}</p>
                  <output className="mt-0.5 block text-xl font-semibold tracking-tight [overflow-wrap:anywhere] @lg:text-2xl">
                    {estimate === null ? "—" : formatPrice(estimate, currency, locale, true)}
                  </output>
                </div>
                <Link href={{ pathname: "/dashboard/chat", query: { model: selected.modelId } }}
                  className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-[#ffae77] px-3 text-xs font-semibold text-[#241407] hover:bg-[#ffc396] @lg:px-4 @lg:text-[13px]">
                  <Icon name="play" className="size-3.5" />{catalog("cardTryPlayground")}
                </Link>
              </div>
            </div>
          </div>
        </div>
      )}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <p id={hintId} role="status" className={`flex items-center gap-2 text-xs ${error ? "text-rose-300" : "text-stone-400"}`}>
          {selected && <><Icon name="info" className="size-4 shrink-0" />{t(error ?? "note")}</>}
        </p>
        <Link href="/dashboard/models" className="text-[13px] font-medium text-[#ffb17b] hover:underline">{overview("browseAll")}</Link>
      </div>
    </section>
  );
}
