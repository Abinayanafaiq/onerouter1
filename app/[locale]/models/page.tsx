import type { Metadata, Viewport } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { auth } from "@/app/lib/auth";
import { BreadcrumbJsonLd } from "@/app/components/breadcrumb-json-ld";
import { LandingFooterLinks } from "@/app/components/landing/landing-footer";
import { LandingHeader } from "@/app/components/landing/landing-header";
import { PackageBrandIcon, brandGroupOf } from "@/app/components/package-brand-icon";
import { serializeJsonLd } from "@/app/lib/json-ld";
import { getEnabledModels } from "@/app/lib/models";
import { toModelCardData } from "@/app/lib/model-card-data";
import { modelDisplayName } from "@/app/lib/model-display-name";
import { getSiteUrl, getSocialImage } from "@/app/lib/site";
import { CopyModelId } from "./copy-model-id";

export const viewport: Viewport = { colorScheme: "light", themeColor: "#c6dbff" };

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Meta" });
  return {
    title: t("modelsTitle"),
    description: t("modelsDescription"),
    alternates: {
      canonical: `/${locale}/models`,
      languages: { "id-ID": "/id/models", "en-US": "/en/models", "x-default": "/id/models" },
    },
    openGraph: {
      images: [getSocialImage(locale)],
      title: `${t("modelsTitle")} | 9inference`,
      description: t("modelsDescription"),
      url: `/${locale}/models`,
    },
  };
}

const wrap = "mx-auto max-w-[1280px] px-5 lg:px-12";

const RATES = [
  { label: "Input", key: "inputPricePerMillion" },
  { label: "Cache", key: "cachedInputPricePerMillion" },
  { label: "Output", key: "outputPricePerMillion" },
] as const;

export default async function PublicModelsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("Models");
  const tc = await getTranslations("Common");
  const lang = locale === "en" ? "en-US" : "id-ID";
  const rp = (n: number) => "Rp" + n.toLocaleString(lang, { maximumFractionDigits: 4 });

  // Hanya READ (SELECT). Urutan model mengikuti pengaturan admin.
  const [session, enabled] = await Promise.all([auth(), getEnabledModels()]);
  const isAuthed = !!session?.user;
  const models = enabled.map(toModelCardData);
  const base = getSiteUrl();

  // Tarif terendah per kolom, hanya dari model yang sedang bisa dipakai.
  const active = models.filter((m) => !m.maintenanceMode);
  const lowest = Object.fromEntries(RATES.map(({ key }) => {
    const prices = active.map((m) => m[key]);
    const min = Math.min(...prices);
    return [key, prices.some((p) => p > min) ? min : null];
  })) as Record<(typeof RATES)[number]["key"], number | null>;
  const hasLowest = Object.values(lowest).some((v) => v !== null);

  // Konteks yang sama untuk semua model cukup ditulis sekali di bawah tabel.
  const contexts = new Set(models.map((m) => m.contextWindow));
  const sharedContext = contexts.size === 1 ? models[0].contextWindow : null;

  const itemList = {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name: t("title"),
    numberOfItems: models.length,
    itemListElement: models.map((m, i) => ({
      "@type": "ListItem",
      position: i + 1,
      url: `${base}/${locale}/models/${encodeURIComponent(m.modelId)}`,
      name: modelDisplayName(m),
    })),
  };

  return (
    <div className="home-sky min-h-screen overflow-x-clip tabular-nums">
      <BreadcrumbJsonLd
        items={[
          { name: tc("home"), path: `/${locale}` },
          { name: t("title"), path: `/${locale}/models` },
        ]}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(itemList) }}
      />
      <LandingHeader isAuthed={isAuthed} />

      <section className="relative isolate min-h-[470px] overflow-hidden bg-[#c6dbff]">
        <img src="/package-dawn.webp" alt="" width="1062" height="340" fetchPriority="high"
          className="absolute inset-0 -z-10 size-full max-w-none object-cover object-top" />
        <div className={`${wrap} pt-[116px] pb-[150px]`}>
          <h1 className="text-[clamp(42px,6vw,72px)] leading-[0.98] font-semibold tracking-[-0.06em]">{t("title")}</h1>
          <p className="mt-[18px] max-w-[480px] text-[19px] leading-[1.4] font-medium">{t("subtitle")}</p>
        </div>
      </section>

      <main className={`${wrap} relative -mt-[130px] pb-[72px]`}>
        {models.length === 0 ? (
          <p className="rounded-3xl bg-white p-12 text-center text-muted-foreground">{t("empty")}</p>
        ) : (
          <>
            {/* Di layar kecil baris tabel berubah menjadi kartu dengan label harga sendiri. */}
            <div className="overflow-hidden rounded-3xl bg-white">
              <table className="w-full text-left max-lg:block">
                <thead className="text-[15px] text-muted-foreground max-lg:sr-only">
                  <tr>
                    <th scope="col" className="w-[41%] py-5 pr-4 pl-7 font-medium">{t("tableHead")}</th>
                    {RATES.map(({ label, key }) => (
                      <th key={key} scope="col" className="px-3 py-5 text-right font-medium">{label}</th>
                    ))}
                    <th scope="col" className="py-5 pr-7 pl-3"><span className="sr-only">{t("copyId")}</span></th>
                  </tr>
                </thead>
                <tbody className="max-lg:block">
                  {models.map((m) => {
                    const brand = brandGroupOf(m.provider + " " + m.name + " " + m.modelId);
                    const name = modelDisplayName(m);
                    return (
                      <tr key={m.id} className="transition-colors hover:bg-[#f4f8ff] max-lg:grid max-lg:grid-cols-3 max-lg:gap-x-2 max-lg:gap-y-4 max-lg:border-t max-lg:border-[#d5e2f8]! max-lg:p-5 max-lg:first:border-t-0! lg:[&>*]:border-t lg:[&>*]:border-[#d5e2f8]!">
                        <th scope="row" className="font-normal max-lg:col-span-3 lg:py-5 lg:pr-4 lg:pl-7">
                          <div className="flex items-center gap-3 lg:gap-4">
                            <span aria-hidden className="grid size-11 shrink-0 place-items-center rounded-[14px] bg-[#e4efff] lg:size-12">
                              {brand ? <PackageBrandIcon group={brand} className="size-[26px] brightness-0" /> : m.provider.charAt(0)}
                            </span>
                            <div className="min-w-0">
                              <Link href={`/models/${encodeURIComponent(m.modelId)}`}
                                className="text-lg leading-[1.2] font-semibold tracking-[-0.035em] underline-offset-4 [overflow-wrap:anywhere] hover:text-accent hover:underline lg:text-xl">
                                {name}
                              </Link>
                              <p className="mt-[3px] text-[13px] text-muted-foreground [overflow-wrap:anywhere]">
                                <code className="font-mono">{m.modelId}</code>
                                {!sharedContext && m.contextWindow && <> · {t("context", { value: m.contextWindow })}</>}
                                {m.maintenanceMode && <> · <strong className="text-foreground">{tc("maintenance")}</strong></>}
                              </p>
                            </div>
                          </div>
                        </th>
                        {RATES.map(({ label, key }) => {
                          const isLowest = !m.maintenanceMode && m[key] === lowest[key];
                          return (
                            <td key={key} className="min-w-0 lg:px-3 lg:py-5 lg:text-right">
                              <span aria-hidden className="mb-1 block text-sm text-muted-foreground lg:hidden">{label}</span>
                              <strong className={`inline-block text-[clamp(16px,5vw,20px)] leading-[1.35] font-semibold tracking-[-0.045em] whitespace-nowrap lg:text-xl xl:text-[23px] ${
                                isLowest ? "-mx-[7px] rounded-lg bg-[#cfe0ff] px-[7px] lg:-mx-[9px] lg:px-[9px] lg:py-0.5" : ""
                              }`}>
                                {rp(m[key])}
                                {isLowest && <span className="sr-only">, {t("lowest")}</span>}
                              </strong>
                            </td>
                          );
                        })}
                        <td className="max-lg:hidden lg:py-5 lg:pr-7 lg:pl-3 lg:text-right">
                          <CopyModelId modelId={m.modelId} name={name} />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <p className="mt-[18px] flex flex-wrap items-center gap-x-6 gap-y-2 text-[15px] leading-normal text-muted-foreground">
              {hasLowest && (
                <span className="inline-flex items-center gap-[9px]">
                  <span aria-hidden className="h-4 w-[22px] rounded-[5px] bg-[#b5cfff]" />{t("lowest")}
                </span>
              )}
              <span className="lg:hidden">{t("perMillion")}</span>
              {sharedContext && <span>{t("contextAll", { value: sharedContext })}</span>}
              <span>1 TOKS = {rp(1000)}</span>
            </p>
          </>
        )}

        <section className="home-dark mt-[72px] flex flex-wrap items-center justify-between gap-x-12 gap-y-7 rounded-[28px] bg-accent p-[clamp(28px,4vw,44px)] text-white">
          <div className="min-w-0 flex-[1_1_420px]">
            <h2 className="text-[clamp(28px,3.4vw,40px)] leading-[1.06] font-semibold tracking-[-0.05em] text-balance">{t("ctaTitle")}</h2>
            <p className="mt-3.5 max-w-[560px] text-[17px] leading-normal text-pretty">
              {t.rich("ctaText", {
                link: (chunks) => (
                  <Link href="/blog/api-model-ai-murah-indonesia" className="underline underline-offset-4">{chunks}</Link>
                ),
              })}
            </p>
          </div>
          <Link href={isAuthed ? "/dashboard" : "/register"}
            className="inline-flex min-h-14 items-center rounded-2xl bg-white px-7 text-[17px] font-semibold text-[#0a1845] transition-colors hover:bg-[#dbe8ff]">
            {isAuthed ? tc("openConsole") : t("getStarted")}
          </Link>
        </section>
      </main>

      <footer className="home-dark bg-[#0a1845] pt-4 pb-10 text-white">
        <div className={wrap}>
          <LandingFooterLinks />
        </div>
      </footer>
    </div>
  );
}
