"use client";

import { Fragment, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { PackageBrandIcon, brandGroupOf } from "@/app/components/package-brand-icon";
import { idrToToks, idrToUsd } from "@/app/lib/constants";
import { API_BASE_URL } from "@/app/lib/site";
import type { ModelCardData } from "@/app/lib/model-card-data";

const icons = {
  search: <><circle cx="10.5" cy="10.5" r="7" /><path d="m16 16 5 5" /></>,
  copy: <><rect x="9" y="9" width="12" height="12" rx="2" /><path d="M15 5V4a1 1 0 0 0-1-1H5a2 2 0 0 0-2 2v9a1 1 0 0 0 1 1h1" /></>,
  check: <path d="m5 12 4 4L19 6" />,
  plus: <path d="M12 5v14M5 12h14" />,
  down: <path d="m6 9 6 6 6-6" />,
  chat: <path d="M5 4h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9l-6 4V6a2 2 0 0 1 2-2Z" />,
  docs: <path d="M12 6C9 4 6 4 2 4v14c4 0 7 0 10 2 3-2 6-2 10-2V4c-4 0-7 0-10 2Zm0 0v14" />,
  image: <><rect x="3" y="3" width="18" height="18" rx="3" /><circle cx="9" cy="9" r="1.5" /><path d="m4 19 6-6 3 3 4-5 4 5" /></>,
  stream: <path d="M3 12h4l3-8 4 16 3-8h4" />,
  text: <path d="M5 7V4h14v3m-7-3v16m-4 0h8" />,
  sort: <path d="M8 20V4L4 8m12-4v16l4-4" />,
};

function Icon({ name, className = "size-4" }: { name: keyof typeof icons; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden className={className}>
      {icons[name]}
    </svg>
  );
}

function CopyButton({ value, label }: { value: string; label: string }) {
  const t = useTranslations("DashModels");
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setState("copied");
    } catch {
      setState("failed");
    }
    setTimeout(() => setState("idle"), 1800);
  }
  return (
    <button type="button" onClick={copy} aria-label={label} title={label}
      className="relative grid size-8 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-white/10 hover:text-foreground">
      <Icon name={state === "copied" ? "check" : "copy"} className={state === "copied" ? "size-4 text-accent" : "size-3.5"} />
      <span role="status" className="absolute bottom-full right-0 z-10 w-max rounded-md bg-foreground px-2 py-1 font-sans text-xs text-background empty:hidden">
        {state === "idle" ? "" : t(state === "copied" ? "copied" : "copyFailed")}
      </span>
    </button>
  );
}

const filters = ["all", "supportsImages", "supportsStreaming"] as const;
const currencies = ["IDR", "TOKS", "USD"] as const;
const rates = [
  ["cardInput", "inputPricePerMillion"],
  ["cardCachedInput", "cachedInputPricePerMillion"],
  ["cardOutput", "outputPricePerMillion"],
] as const;
const sorts = ["sortFeatured", "sortPriceAsc", "sortPriceDesc", "sortName"] as const;

export function ModelsMarketplace({ models, providers }: {
  models: ModelCardData[];
  providers: string[];
}) {
  const t = useTranslations("DashModels");
  const locale = useLocale();
  const [query, setQuery] = useState("");
  const [provider, setProvider] = useState("");
  const [sort, setSort] = useState<(typeof sorts)[number]>("sortFeatured");
  const [filter, setFilter] = useState<(typeof filters)[number]>("all");
  const [currency, setCurrency] = useState<(typeof currencies)[number]>("IDR");
  const [expanded, setExpanded] = useState<string | null>(null);

  const term = query.trim().toLowerCase();
  const filtered = models.filter((model) =>
    (!provider || model.provider === provider) &&
    (filter === "all" || model[filter]) &&
    [model.name, model.modelId, model.provider].some((s) => s.toLowerCase().includes(term))
  );
  if (sort === "sortName") filtered.sort((a, b) => a.name.localeCompare(b.name, locale));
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
        <table className="block w-full text-left text-sm @min-[49rem]:table" aria-label={t("title")}>
          <thead className="hidden bg-white/[0.025] text-xs text-muted-foreground @min-[49rem]:table-header-group [&_th]:px-2 [&_th]:py-3.5 [&_th]:font-medium">
            <tr>
              <th scope="col" className="pl-3!">{t("title")}</th>
              <th scope="col" className="hidden @min-[58rem]:table-cell">{t("features")}</th>
              <th scope="col">{t("cardContext")}</th>
              {rates.map(([label]) => <th key={label} scope="col" className="text-right">{t(label)}</th>)}
              <th scope="col"><span className="sr-only">{t("actions")}</span></th>
            </tr>
          </thead>
          <tbody className="block @min-[49rem]:table-row-group">
            {filtered.map((m) => {
              const brand = brandGroupOf(m.provider + " " + m.name + " " + m.modelId);
              const open = expanded === m.id;
              const capabilities = [
                { enabled: m.supportsText, name: "text", label: t("text") },
                { enabled: m.supportsImages, name: "image", label: t("supportsImages") },
                { enabled: m.supportsStreaming, name: "stream", label: t("supportsStreaming") },
              ] as const;
              const features = capabilities.filter((cap) => cap.enabled);
              const toggle = () => setExpanded(open ? null : m.id);
              return (
                <Fragment key={m.id}>
                  <tr className="grid grid-cols-3 gap-y-4 border-b py-5 hover:bg-white/[0.02] @min-[49rem]:table-row @min-[49rem]:[&>td]:px-2 @min-[49rem]:[&>td]:py-5">
                    <th scope="row" className="col-span-3 min-w-0 font-normal @min-[49rem]:max-w-72 @min-[49rem]:py-5 @min-[49rem]:pl-3 @min-[49rem]:pr-2">
                      <div className="flex items-center gap-3">
                        <div className="grid size-10 shrink-0 place-items-center rounded-xl border bg-white/[0.035]" aria-hidden>
                          {brand ? <PackageBrandIcon group={brand} className="size-6" /> : m.provider.charAt(0)}
                        </div>
                        <div className="min-w-0">
                          <button type="button" aria-expanded={open} onClick={toggle}
                            className="block rounded text-left text-[15px] font-semibold tracking-tight [overflow-wrap:anywhere] hover:text-accent">
                            {m.name}
                          </button>
                          <div className="-mb-1 flex items-center">
                            <code className="break-all text-xs text-muted-foreground">{m.modelId}</code>
                            <CopyButton value={m.modelId} label={t("cardCopyId") + " " + m.modelId} />
                          </div>
                        </div>
                      </div>
                    </th>
                    <td className="col-span-2 @min-[49rem]:hidden @min-[58rem]:table-cell">
                      <div className="flex items-center gap-3 text-muted-foreground">
                        {features.map((cap) => (
                          <span key={cap.name} title={cap.label} className="inline-flex items-center gap-1 text-xs">
                            <Icon name={cap.name} /><span className="sr-only">{cap.label}</span>
                          </span>
                        ))}
                      </div>
                    </td>
                    <td className="text-right text-xs tabular-nums text-foreground/80 @min-[49rem]:text-left @min-[49rem]:text-sm">
                      <span className="text-muted-foreground @min-[49rem]:hidden">{t("cardContext")} </span>
                      {m.contextWindow || "—"}
                    </td>
                    {rates.map(([label, field]) => (
                      <td key={field} className="min-w-0 tabular-nums [overflow-wrap:anywhere] @min-[49rem]:text-right">
                        <span className="mb-1 block text-xs text-muted-foreground @min-[49rem]:hidden">{t(label)}</span>
                        <span className="font-medium">{price(m[field])}</span>
                      </td>
                    ))}
                    <td className="col-span-3">
                      <div className="flex items-center justify-end gap-2">
                        <Link href={{ pathname: "/dashboard/chat", query: { model: m.modelId } }}
                          className="inline-flex flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-lg border bg-white/[0.035] px-3 py-2 text-xs font-medium hover:bg-accent/10 hover:text-accent @min-[49rem]:flex-none">
                          <Icon name="chat" className="size-3.5" />{t("tryChat")}
                        </Link>
                        <button type="button" onClick={toggle} aria-expanded={open} aria-label={t("details") + " " + m.name}
                          className="grid size-9 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-white/5 hover:text-foreground">
                          <Icon name="down" className={open ? "size-4 rotate-180" : "size-4"} />
                        </button>
                      </div>
                    </td>
                  </tr>
                  {open && (
                    <tr className="block border-b bg-white/[0.025] @min-[49rem]:table-row">
                      <td colSpan={7} className="block p-4 @min-[49rem]:table-cell @min-[49rem]:pl-16">
                        {m.description && <p className="mb-3 max-w-prose leading-relaxed [overflow-wrap:anywhere]">{m.description}</p>}
                        <div className="flex flex-wrap gap-x-5 gap-y-2 text-xs text-muted-foreground">
                          <span>{m.provider}</span>
                          {features.map((cap) => <span key={cap.name} className="flex items-center gap-1.5"><Icon name={cap.name} />{cap.label}</span>)}
                          <Link className="text-accent hover:underline" href={"/models/" + encodeURIComponent(m.modelId)}>{t("details")}</Link>
                        </div>
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      )}
    </div>
  );
}
