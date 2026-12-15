"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { PackageBrandIcon, brandGroupOf } from "@/app/components/package-brand-icon";
import type { ModelCardData } from "@/app/lib/model-card-data";

export type { ModelCardData };

const TOKS_TO_RP = 1000;
const TOKS_TO_USD = 0.0553;

function fmtToksUsd(rp: number, locale: string): string {
  const toks = rp / TOKS_TO_RP;
  const toksStr = toks.toLocaleString(locale, { maximumFractionDigits: 4 });
  const usdStr = "US$" + (toks * TOKS_TO_USD).toFixed(2);
  return `${toksStr} TOKS · ${usdStr}`;
}

const PROVIDER_STYLE: Record<string, { avatar: string; dot: string }> = {
  GLM: { avatar: "text-emerald-300 border-emerald-500/25 bg-emerald-500/10", dot: "bg-emerald-400" },
  DeepSeek: { avatar: "text-violet-300 border-violet-500/25 bg-violet-500/10", dot: "bg-violet-400" },
  Alibaba: { avatar: "text-orange-300 border-orange-500/25 bg-orange-500/10", dot: "bg-orange-400" },
  "Moonshot AI": { avatar: "text-sky-300 border-sky-500/25 bg-sky-500/10", dot: "bg-sky-400" },
  MiniMax: { avatar: "text-pink-300 border-pink-500/25 bg-pink-500/10", dot: "bg-pink-400" },
};

const DEFAULT_STYLE = {
  avatar: "text-muted-foreground border-white/10 bg-white/[0.04]",
  dot: "bg-white/40",
};

function capabilityKeys(m: ModelCardData): string[] {
  const tags: string[] = [];
  const hay = (m.name + " " + m.modelId).toLowerCase();
  if (m.supportsText) tags.push("capChat");
  if (/code|coder/.test(hay)) tags.push("capCoding");
  if (m.supportsImages) tags.push("capVision");
  if (m.supportsStreaming) tags.push("capStreaming");
  if (/pro|reason|o1/.test(hay) && tags.length < 4) tags.push("capReasoning");
  return tags.slice(0, 4);
}

function CopyIdButton({ modelId }: { modelId: string }) {
  const t = useTranslations("DashModels");
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(modelId);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      /* ignore */
    }
  }
  return (
    <button
      type="button"
      onClick={copy}
      className="group/copy inline-flex max-w-full items-center gap-1.5 rounded-md py-0.5 text-xs text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-accent"
      aria-label={t("cardCopyId") + " " + modelId}
      title={t("cardCopyId")}
    >
      <span className="break-all text-left font-mono">{modelId}</span>
      {copied ? (
        <svg viewBox="0 0 24 24" fill="none" className="h-3.5 w-3.5 shrink-0 text-accent">
          <path d="m5 13 4 4L19 7" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      ) : (
        <svg viewBox="0 0 24 24" fill="none" className="h-3.5 w-3.5 shrink-0 opacity-75 transition group-hover/copy:opacity-100">
          <rect x="9" y="9" width="11" height="11" rx="2" stroke="currentColor" strokeWidth="1.8" />
          <path d="M5 15V5a2 2 0 0 1 2-2h10" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      )}
    </button>
  );
}

export function ModelCard({ model }: { model: ModelCardData }) {
  const t = useTranslations("DashModels");
  const locale = useLocale();
  const style = PROVIDER_STYLE[model.provider] ?? DEFAULT_STYLE;
  const caps = capabilityKeys(model);
  const rates = [
    { label: t("cardInput"), price: model.inputPricePerMillion },
    { label: t("cardCachedInput"), price: model.cachedInputPricePerMillion },
    { label: t("cardOutput"), price: model.outputPricePerMillion },
  ];
  const brand = brandGroupOf(model.provider + " " + model.name + " " + model.modelId);

  return (
    <article className="@container min-w-0 rounded-2xl border bg-card">
      <div className="grid grid-cols-1 gap-5 p-4 @sm:p-6 @min-[46rem]:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] @min-[46rem]:gap-x-8">
        <div className="min-w-0">
          {/* Header: avatar + name + provider */}
          <div className="flex items-start gap-3">
            <div
              className={`flex size-11 shrink-0 items-center justify-center rounded-xl border text-sm font-bold ${style.avatar}`}
              aria-hidden
            >
              {brand ? (
                <PackageBrandIcon group={brand} className="size-6" />
              ) : (
                model.provider.charAt(0).toUpperCase()
              )}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <h3 className="text-lg font-semibold leading-snug tracking-tight [overflow-wrap:anywhere] @sm:text-xl" title={model.name}>
                  {model.name}
                </h3>
                {model.maintenanceMode && (
                  <span className="shrink-0 rounded-full border border-amber-500/30 bg-amber-500/10 px-1.5 py-0.5 text-[10px] font-medium text-amber-400">
                    {t("cardMaintenance")}
                  </span>
                )}
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${style.dot}`} />
                <span className="mr-1.5 text-xs text-muted-foreground [overflow-wrap:anywhere]">{model.provider}</span>
                <CopyIdButton modelId={model.modelId} />
              </div>
            </div>
          </div>

          {model.description && (
            <p className="mt-4 text-sm [overflow-wrap:anywhere] leading-relaxed text-muted-foreground">
              {model.description}
            </p>
          )}

          {/* Capabilities + context */}
          <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-foreground/85">
            {model.contextWindow && (
              <span className="inline-flex items-center gap-1.5 font-medium tabular-nums">
                <svg viewBox="0 0 24 24" fill="none" className="h-3 w-3 text-muted-foreground">
                  <path d="M4 7h16M4 12h16M4 17h10" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                </svg>
                {t("cardContext")} {model.contextWindow}
              </span>
            )}
            {caps.map((c) => (
              <span
                key={c}
                className="inline-flex items-center gap-1"
              >
                <svg viewBox="0 0 24 24" fill="none" className="h-3 w-3 text-accent">
                  <path d="m5 13 4 4L19 7" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
                {t(c)}
              </span>
            ))}
          </div>
        </div>

        <div className="min-w-0 border-t-[1px] border-white/10 pt-4 @min-[46rem]:col-start-2 @min-[46rem]:row-span-2 @min-[46rem]:row-start-1 @min-[46rem]:border-t-0 @min-[46rem]:border-l-[1px] @min-[46rem]:pt-0 @min-[46rem]:pl-8">
          <h4 className="mb-1 text-sm font-semibold">{t("cardPricing")}</h4>
          <dl className="divide-y divide-white/[0.07]">
            {rates.map(({ label, price }) => (
              <div key={label} className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 py-2.5 last:pb-0">
                <dt className="text-sm text-muted-foreground">{label}</dt>
                <dd className="ml-auto min-w-0 text-right tabular-nums [overflow-wrap:anywhere]">
                  <div className="font-semibold tracking-tight">Rp{price.toLocaleString(locale, { maximumFractionDigits: 4 })}</div>
                  <div className="mt-0.5 text-xs text-muted-foreground">{fmtToksUsd(price, locale)}</div>
                </dd>
              </div>
            ))}
          </dl>
        </div>

        <Link
          href={{ pathname: "/dashboard/chat", query: { model: model.modelId } }}
          className="inline-flex items-center justify-center gap-2 self-end rounded-lg bg-accent px-4 py-2.5 text-sm font-semibold text-background transition-colors hover:bg-accent/90 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent @min-[46rem]:justify-self-start"
        >
          <svg viewBox="0 0 24 24" fill="none" className="size-4" aria-hidden>
            <path d="M6 4.8a1 1 0 0 1 1.52-.85l12 7.2a1 1 0 0 1 0 1.7l-12 7.2A1 1 0 0 1 6 19.2Z" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
          </svg>
          {t("cardTryPlayground")}
        </Link>
      </div>
    </article>
  );
}
