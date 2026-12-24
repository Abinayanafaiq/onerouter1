"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { PackageBrandIcon, brandGroupOf } from "@/app/components/package-brand-icon";
import { idrToToks, idrToUsd } from "@/app/lib/constants";
import { API_BASE_URL } from "@/app/lib/site";
import type { ModelCardData } from "@/app/lib/model-card-data";
import { modelDisplayName } from "@/app/lib/model-display-name";
import { floorTokens, tokensFor, type EstimateMode } from "@/app/lib/token-estimate";
import { CopyButton, Icon, currencies, rates } from "@/app/components/model-controls";
import { TokenEstimator, sliderMax } from "./token-estimator";

const filters = ["all", "supportsImages", "supportsStreaming"] as const;
const sorts = ["sortFeatured", "sortPriceAsc", "sortPriceDesc", "sortName"] as const;

// Saldo di bawah ini terlalu kecil untuk jadi contoh, jadi slider mulai dari contoh.
const MIN_BALANCE = 5_000;
const EXAMPLE_AMOUNT = 50_000;

const brandColors: Record<string, string> = {
  deepseek: "#2f4df0", qwen: "#6b2fe0", kimi: "#4a4d43", glm: "#0f6e66",
  claude: "#a8452b", gemini: "#1a5fd0", minimax: "#bd2355",
};
const barColor = (brand: string | null, modelId: string) =>
  /:fast$/i.test(modelId) ? "#c23a10" : (brand && brandColors[brand]) || "#4a4d43";

/** Kolom harga yang disorot untuk tiap cara menghitung. */
const modeField = {
  mix: null, cache: "cachedInputPricePerMillion", input: "inputPricePerMillion", output: "outputPricePerMillion",
} as const;
const priceOrder = [rates[1], rates[0], rates[2]];

export function ModelsMarketplace({ models, providers, balance }: {
  models: ModelCardData[];
  providers: string[];
  /** Saldo wallet dalam rupiah. */
  balance: number;
}) {
  const t = useTranslations("DashModels");
  const locale = useLocale();
  const [query, setQuery] = useState("");
  const [provider, setProvider] = useState("");
  const [sort, setSort] = useState<(typeof sorts)[number]>("sortFeatured");
  const [filter, setFilter] = useState<(typeof filters)[number]>("all");
  const [currency, setCurrency] = useState<(typeof currencies)[number]>("IDR");
  const [expanded, setExpanded] = useState<string | null>(null);
  const [mode, setMode] = useState<EstimateMode>("mix");
  const ownBalance = balance >= MIN_BALANCE ? Math.floor(balance) : null;
  const [amount, setAmount] = useState(ownBalance ?? EXAMPLE_AMOUNT);

  const term = query.trim().toLowerCase();
  const filtered = models.filter((model) =>
    (!provider || model.provider === provider) &&
    (filter === "all" || model[filter]) &&
    [model.name, modelDisplayName(model), model.modelId, model.provider].some((s) => s.toLowerCase().includes(term))
  );
  if (sort === "sortName") filtered.sort((a, b) => modelDisplayName(a).localeCompare(modelDisplayName(b), locale));
  if (sort === "sortPriceAsc") filtered.sort((a, b) => a.inputPricePerMillion - b.inputPricePerMillion);
  if (sort === "sortPriceDesc") filtered.sort((a, b) => b.inputPricePerMillion - a.inputPricePerMillion);

  const number = new Intl.NumberFormat(locale, {
    minimumFractionDigits: currency === "USD" ? 2 : 0,
    maximumFractionDigits: currency === "IDR" ? 4 : currency === "USD" ? 11 : 7,
  });
  function price(rp: number) {
    if (currency === "TOKS") return number.format(idrToToks(rp));
    if (currency === "USD") return "$" + number.format(Number(idrToUsd(rp).toPrecision(4)));
    return "Rp" + number.format(rp);
  }

  // Judul dan batang memakai model yang sedang tampil. Batang penuh berarti
  // token terbanyak yang bisa didapat saat slider di ujung kanan.
  const compact = new Intl.NumberFormat(locale, { notation: "compact", compactDisplay: "long", maximumFractionDigits: 1 });
  const paid = (filtered.length ? filtered : models)
    .map((model) => tokensFor(1, model, mode)).filter(Number.isFinite);
  const bestPerRupiah = paid.length ? Math.max(...paid) : 0;
  const bestAtMax = bestPerRupiah * sliderMax(ownBalance ?? 0);
  function tokenLabel(tokens: number) {
    const parts = compact.formatToParts(floorTokens(tokens));
    const unit = parts.filter((p) => p.type === "compact").map((p) => p.value).join("").trim();
    const value = parts.filter((p) => p.type !== "compact").map((p) => p.value).join("").trim();
    return { value, unit };
  }
  const best = tokenLabel(bestPerRupiah * amount);

  return (
    <div className="@container mx-auto max-w-7xl [&_button]:cursor-pointer [&_select]:cursor-pointer [&_:focus-visible]:outline-2 [&_:focus-visible]:outline-offset-2 [&_:focus-visible]:outline-accent">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight @min-[21rem]:text-3xl @lg:gap-3 @lg:text-4xl">
          {t("title")}
          <span className="rounded-md bg-white/[0.07] px-2 py-1 text-xs font-medium tracking-normal text-muted-foreground" role="status">
            {filtered.length}
          </span>
        </h1>
        <div className="flex items-center gap-1 @sm:gap-3">
          <Link href="/dashboard/docs" aria-label={t("docs")} title={t("docs")}
            className="flex items-center gap-2 rounded-md p-2 text-sm text-muted-foreground hover:text-foreground">
            <Icon name="docs" /><span className="hidden @lg:inline">{t("docs")}</span>
          </Link>
          <Link href="/dashboard/api-keys?create=1"
            className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-accent px-2.5 text-xs font-semibold @sm:px-3 @sm:text-sm text-background hover:bg-accent/90">
            <Icon name="plus" />{t("createKey")}
          </Link>
        </div>
      </header>

      {bestPerRupiah > 0 && (
        <TokenEstimator amount={amount} onAmount={setAmount} mode={mode} onMode={setMode}
          tokens={[best.value, best.unit].filter(Boolean).join(" ")} balance={ownBalance} />
      )}

      <div className="mt-7 flex flex-wrap items-center justify-between gap-3">
        <div className="flex w-full min-w-0 flex-wrap gap-2 @min-[52rem]:w-auto @min-[52rem]:flex-1">
          <label className={`flex h-10 min-w-0 flex-1 items-center ${providers.length > 1 ? "basis-full @lg:basis-0" : ""} gap-2 rounded-lg border bg-white/[0.025] px-3 text-muted-foreground focus-within:ring-1 focus-within:ring-accent`}>
            <Icon name="search" className="size-4 shrink-0" />
            <input type="search" aria-label={t("searchPlaceholder")} value={query}
              onChange={(event) => setQuery(event.target.value)} placeholder={t("searchPlaceholder")}
              className="min-w-0 flex-1 bg-transparent text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none!" />
          </label>
          {providers.length > 1 && (
            <select aria-label={t("providerFilter")} value={provider} onChange={(event) => setProvider(event.target.value)}
              className="h-10 min-w-0 max-w-full flex-1 rounded-lg border bg-card px-2 text-sm @lg:max-w-44 @lg:flex-auto">
              <option value="">{t("allProviders")}</option>
              {providers.map((p) => <option key={p}>{p}</option>)}
            </select>
          )}
          <label className="relative flex h-10 items-center justify-between gap-2 rounded-lg border bg-white/[0.025] px-3 text-muted-foreground hover:text-foreground focus-within:ring-1 focus-within:ring-accent">
            <Icon name="sort" />
            <span className={providers.length > 1 ? "text-sm" : "hidden text-sm @lg:inline"}>{t(sort)}</span>
            <select className="absolute inset-0 size-full opacity-0" title={t("sortLabel")} value={sort} aria-label={t("sortLabel")}
              onChange={(event) => setSort(event.target.value as (typeof sorts)[number])}>
              {sorts.map((s) => <option key={s} value={s}>{t(s)}</option>)}
            </select>
          </label>
        </div>
        <div className="flex w-full max-w-full items-center justify-between gap-2 text-xs text-muted-foreground @min-[52rem]:ml-4 @min-[52rem]:w-auto">
          <span className="hidden shrink-0 @min-[20rem]:inline">Base URL</span>
          <div className="flex min-w-0 items-center justify-between rounded-lg border bg-white/[0.025] py-[3px] pl-3 pr-1 @max-[20rem]:w-full">
            <code className="select-all break-all text-foreground/85">{API_BASE_URL}</code>
            <CopyButton label={t("copyUrl")} value={API_BASE_URL} />
          </div>
        </div>
      </div>

      <div className="mt-5 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b">
        <div className="flex items-center gap-4 @lg:gap-6">
          {filters.map((key) => (
            <button key={key} type="button" aria-pressed={filter === key} onClick={() => setFilter(key)}
              className={`relative flex items-center gap-1.5 py-3.5 text-sm font-medium hover:text-foreground ${filter === key ? "text-foreground" : "text-muted-foreground"}`}>
              {key !== "all" && <Icon name={key === "supportsImages" ? "image" : "stream"} />}
              {t(key)}
              {filter === key && <span className="absolute inset-x-0 -bottom-px h-0.5 bg-accent" />}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap w-full items-center justify-between gap-2 pb-2 text-xs text-muted-foreground @min-[40rem]:w-auto @min-[40rem]:pb-0">
          {t("cardPricing")}
          <div className="flex rounded-lg bg-white/[0.055] p-0.5">
            {currencies.map((unit) => (
              <button key={unit} type="button" aria-pressed={currency === unit} onClick={() => setCurrency(unit)}
                className="rounded-md px-2 py-1.5 @sm:px-2.5 font-medium hover:text-foreground aria-pressed:bg-white/10 aria-pressed:text-foreground">
                {unit}
              </button>
            ))}
          </div>
        </div>
      </div>
      {filtered.length === 0 ? (
        <div className="py-16 text-center">
          <p className="font-medium">{t("emptyTitle")}</p>
          {models.length > 0 && (
            <button type="button" onClick={() => { setQuery(""); setProvider(""); setFilter("all"); }}
              className="mt-3 rounded text-sm text-accent hover:underline">{t("clearFilters")}</button>
          )}
        </div>
      ) : (
        <ul className="mt-4 grid gap-2.5 tabular-nums" aria-label={t("title")}>
          {filtered.map((m) => {
            const brand = brandGroupOf(m.provider + " " + m.name + " " + m.modelId);
            const name = modelDisplayName(m);
            const open = expanded === m.id;
            const tokens = tokensFor(amount, m, mode);
            const label = Number.isFinite(tokens) ? tokenLabel(tokens) : null;
            const width = label ? Math.min(100, Math.max(1.2, (tokens / bestAtMax) * 100)) : 100;
            const features = ([
              { enabled: m.supportsText, name: "text", label: t("text") },
              { enabled: m.supportsImages, name: "image", label: t("supportsImages") },
              { enabled: m.supportsStreaming, name: "stream", label: t("supportsStreaming") },
            ] as const).filter((cap) => cap.enabled);
            const toggle = () => setExpanded(open ? null : m.id);
            return (
              <li key={m.id} className="@container min-w-0 rounded-[20px] border bg-card-2">
                <div className="relative isolate">
                  <div aria-hidden className="absolute inset-0 -z-10 overflow-hidden rounded-t-[19px]">
                    <div className="h-full motion-safe:transition-[width] motion-safe:duration-500 motion-safe:ease-out"
                      style={{ width: `${width}%`, background: barColor(brand, m.modelId) }} />
                  </div>
                  <div className="flex min-h-20 flex-wrap items-center gap-x-4 gap-y-2.5 px-4 py-3">
                    <div className="grid size-12 shrink-0 place-items-center rounded-[13px] bg-[#0c0d0b]" aria-hidden>
                      {brand === "deepseek"
                        ? <img src="/logos/deepseek-harness.svg" alt="" width="28" height="28" className="size-7" />
                        : brand ? <PackageBrandIcon group={brand} className="size-7" /> : m.provider.charAt(0)}
                    </div>
                    <div className="min-w-0 grow basis-[calc(100%-4rem)] @min-[40rem]:basis-[200px]">
                      <h3>
                        <button type="button" aria-expanded={open} onClick={toggle}
                          className="block rounded text-left text-[17px] leading-tight font-semibold tracking-[-0.03em] [overflow-wrap:anywhere] hover:underline @min-[40rem]:text-[19px]">
                          {name}
                        </button>
                      </h3>
                      <div className="-mb-1.5 flex items-center text-foreground/85 [--muted-foreground:currentColor]">
                        <code className="text-xs break-all">{m.modelId}</code>
                        <CopyButton value={m.modelId} label={t("cardCopyId") + " " + m.modelId} />
                      </div>
                    </div>
                    <p className="shrink-0 text-[26px] leading-none font-semibold tracking-[-0.055em] @min-[40rem]:text-[30px]">
                      {label ? <>
                        {label.value}{" "}
                        <span className="text-[13px] tracking-[-0.01em] @max-[40rem]:mt-1 @max-[40rem]:block @min-[40rem]:text-sm">
                          {t("estUnit", { unit: label.unit, mode }).trim()}
                        </span>
                      </> : t("estFree")}
                    </p>
                    <div className="ml-auto flex items-center gap-1">
                      <Link href={{ pathname: "/dashboard/chat", query: { model: m.modelId } }}
                        className="inline-flex min-h-[46px] items-center whitespace-nowrap rounded-xl bg-foreground px-4 text-sm font-semibold text-background hover:bg-accent">
                        {t("tryChat")}
                      </Link>
                      <button type="button" onClick={toggle} aria-expanded={open} aria-label={t("details") + " " + name}
                        className="grid size-10 shrink-0 place-items-center rounded-lg text-foreground/80 hover:bg-white/10 hover:text-foreground">
                        <Icon name="down" className={open ? "size-4 rotate-180" : "size-4"} />
                      </button>
                    </div>
                  </div>
                </div>
                <dl className="grid grid-cols-3 gap-3 px-4 pt-3 pb-4">
                  {priceOrder.map(([key, field]) => (
                    <div key={field} className={`min-w-0 ${modeField[mode] === field ? "text-accent" : ""}`}>
                      <dt className="text-[13px] font-medium @min-[40rem]:text-sm">{t(key)}</dt>
                      <dd className="mt-0.5 text-[clamp(15px,5cqw,32px)] leading-[1.1] font-bold tracking-[-0.05em] [overflow-wrap:anywhere]">{price(m[field])}</dd>
                    </div>
                  ))}
                </dl>
                {open && (
                  <div className="border-t px-4 py-4 text-sm">
                    {m.description && <p className="mb-3 max-w-prose leading-relaxed [overflow-wrap:anywhere]">{m.description}</p>}
                    <div className="flex flex-wrap gap-x-5 gap-y-2 text-xs text-muted-foreground">
                      <span>{m.provider}</span>
                      <span>{t("cardContext")} {m.contextWindow || "—"}</span>
                      {features.map((cap) => <span key={cap.name} className="flex items-center gap-1.5"><Icon name={cap.name} />{cap.label}</span>)}
                      <Link className="text-accent hover:underline" href={"/models/" + encodeURIComponent(m.modelId)}>{t("details")}</Link>
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
