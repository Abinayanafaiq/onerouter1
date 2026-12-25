import type { Metadata, Viewport } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { auth } from "@/app/lib/auth";
import { getEnabledModels } from "@/app/lib/models";
import { toModelCardData, type ModelCardData } from "@/app/lib/model-card-data";
import { modelDisplayName } from "@/app/lib/model-display-name";
import { serializeJsonLd } from "@/app/lib/json-ld";
import { getSocialImage } from "@/app/lib/site";
import { getAllPackages } from "@/app/lib/packages";
import { getUnlimitedOffersFor } from "@/app/lib/unlimited-offers";
import { PackageBrandIcon, brandGroupOf } from "@/app/components/package-brand-icon";
import { LandingHeader } from "@/app/components/landing/landing-header";
import { CodeTabs } from "@/app/components/landing/code-tabs";
import { TokenStream } from "@/app/components/landing/token-stream";
import { PackagePricing, type LandingPackage } from "@/app/components/landing/package-pricing";
import { MobilePackageCta } from "@/app/components/landing/mobile-package-cta";
import { BrandMark } from "@/app/components/landing/brand-logo";

export const viewport: Viewport = { colorScheme: "light", themeColor: "#a8cdff" };

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Meta" });
  const image = getSocialImage(locale);
  return {
    title: t("homeTitle"),
    description: t("homeDescription"),
    alternates: {
      canonical: `/${locale}`,
      languages: { "id-ID": "/id", "en-US": "/en", "x-default": "/id" },
    },
    openGraph: {
      images: [image],
      title: `9inference — ${t("tagline")}`,
      description: t("homeDescription"),
      type: "website",
      url: `/${locale}`,
      locale: locale === "en" ? "en_US" : "id_ID",
    },
    twitter: {
      card: "summary_large_image",
      images: [image],
      title: `9inference — ${t("tagline")}`,
      description: t("homeDescription"),
    },
  };
}

/** Sama dengan pengelompokan di halaman Beli Paket (dashboard). */
const MODEL_GROUPS = [
  { key: "glm", label: "GLM" },
  { key: "kimi", label: "Kimi" },
  { key: "deepseek", label: "DeepSeek" },
  { key: "gemini", label: "Gemini" },
  { key: "qwen", label: "Qwen" },
  { key: "minimax", label: "MiniMax" },
  { key: "claude", label: "Claude" },
] as const;

function packageGroup(allowedModels: string[]): string {
  if (allowedModels.length === 0) return "general";
  return (
    MODEL_GROUPS.find(({ key }) => allowedModels.every((m) => m.toLowerCase().includes(key)))?.key ?? "other"
  );
}

/** Alat yang bisa memakai API key 9inference, mengikuti panduan di /dashboard/docs. */
const DIRECT_TOOLS = [
  { name: "OpenCode", logo: "/logos/harness/opencode.svg" },
  { name: "Zed", logo: "/logos/zed.svg" },
  { name: "OpenAI SDK", logo: "/logos/harness/openai.svg" },
];
const ROUTER_TOOLS = [
  { name: "Claude Code", logo: "/logos/harness/claudecode.svg" },
  { name: "Codex", logo: "/logos/harness/codex.svg" },
  { name: "Cursor", logo: "/logos/harness/cursor.svg" },
  { name: "Cline", logo: "/logos/harness/cline.svg" },
];

const primary = "inline-flex min-h-[60px] items-center justify-center rounded-2xl bg-[#0a1845] px-8 text-lg font-semibold text-white transition-colors hover:bg-accent";
const secondary = "inline-flex min-h-[60px] items-center justify-center rounded-2xl bg-white px-[26px] text-lg font-semibold transition-colors hover:bg-[#dbe8ff]";
const wrap = "mx-auto max-w-[1280px] px-5 lg:px-12";
const h2 = "text-[clamp(30px,4vw,46px)] leading-[1.04] font-semibold tracking-[-0.055em] text-balance";

export default async function Home({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("Landing");
  const tf = await getTranslations("Footer");
  const tc = await getTranslations("Common");
  const isEn = locale === "en";
  const lang = isEn ? "en-US" : "id-ID";
  const rp = (n: number) => "Rp" + n.toLocaleString(lang, { maximumFractionDigits: 4 });

  // Hanya READ (SELECT), tidak ada penulisan ke database di halaman ini.
  const [session, enabledModels, allPackages] = await Promise.all([
    auth(),
    getEnabledModels(),
    getAllPackages(),
  ]);
  const isAuthed = !!session?.user;
  const unlimitedOffers = await getUnlimitedOffersFor((session?.user as { id?: string } | undefined)?.id);
  const models: ModelCardData[] = enabledModels.map(toModelCardData);
  const active = models.filter((m) => !m.maintenanceMode);

  // Merek yang disebut di halaman selalu mengikuti model yang benar-benar dijual.
  const brandNames = [...new Set(active.map((m) => brandGroupOf(m.provider + " " + m.name + " " + m.modelId)))]
    .flatMap((key) => MODEL_GROUPS.find((g) => g.key === key)?.label ?? []);
  const brands = brandNames.length
    ? new Intl.ListFormat(lang, { type: "conjunction" }).format(brandNames)
    : isEn ? "popular AI models" : "model AI populer";

  // Paket yang stoknya habis tidak ditampilkan di landing page; urut dari harga termurah.
  const landingPackages: LandingPackage[] = allPackages
    .filter((p) => p.stock > 0)
    .sort((a, b) => a.price - b.price)
    .map((p) => ({
      id: p.id,
      name: p.name,
      price: p.price,
      toksPrice: p.toksPrice ?? null,
      tokenQuota: Number(p.tokenQuota),
      durationDays: p.durationDays,
      stock: p.stock,
      isPromo: p.isPromo,
      highlight: !!p.highlight,
      isSpecial: (p.allowedModels?.length ?? 0) > 0,
      group: packageGroup(p.allowedModels ?? []),
      features: p.features,
    }));
  const groupKeys = ["general", ...MODEL_GROUPS.map((g) => g.key), "other"].filter((k) =>
    landingPackages.some((p) => p.group === k),
  );
  const packageGroups = groupKeys.map((key) => ({
    key,
    title:
      MODEL_GROUPS.find((g) => g.key === key)?.label ??
      (key === "general" ? (isEn ? "All models" : "Semua model") : isEn ? "Others" : "Lainnya"),
  }));
  const cheapest = landingPackages[0];
  const largest = landingPackages.reduce<LandingPackage | undefined>(
    (a, b) => (!a || b.tokenQuota > a.tokenQuota ? b : a), undefined);

  const offer = [...unlimitedOffers].sort((a, b) => a.price - b.price)[0];
  const offerTitle = offer && (offer.title ?? (isEn ? `${offer.models.length} models` : `${offer.models.length} model`));
  const offerTime = offer && (offer.days === 1 ? (isEn ? "24 hours" : "24 jam") : isEn ? `${offer.days} days` : `${offer.days} hari`);

  const minInput = active.length ? Math.min(...active.map((m) => m.inputPricePerMillion)) : null;
  const minCache = active.length ? Math.min(...active.map((m) => m.cachedInputPricePerMillion)) : null;
  const startPrices = [offer?.price, cheapest?.price].filter((n): n is number => n !== undefined);
  const startPrice = startPrices.length ? Math.min(...startPrices) : null;
  const million = (n: number) => (n / 1_000_000).toLocaleString(lang, { maximumFractionDigits: 1 }) + (isEn ? " million" : " juta");

  // Judul mengikuti stok: tawaran Unlimited selama ada slot, lalu harga per token.
  const headline = offer
    ? isEn ? ["Unlimited tokens", `${offerTime}, ${rp(offer.price)}`] : ["Token sepuasnya", `${offerTime}, ${rp(offer.price)}`]
    : minInput !== null
      ? isEn ? ["1 million input tokens", `from ${rp(minInput)}`] : ["1 juta token input", `mulai ${rp(minInput)}`]
      : isEn ? ["AI model APIs", "priced in rupiah"] : ["API model AI", "dalam rupiah"];
  const intro = offer
    ? isEn ? [offerTitle, "Pay once with QRIS and get your API key right away."] : [offerTitle, "Bayar sekali pakai QRIS, API key langsung jadi."]
    : isEn ? [`${brands} with one API key`, "Pay with QRIS, no subscription."] : [`${brands} dengan satu API key`, "Bayar pakai QRIS, tanpa langganan."];

  const FAQS = isEn
    ? [
        { q: "Unlimited, pay per token, or a token package?", a: "Pick Unlimited to use one model freely for a set time. Pick pay per token if your usage varies: you only pay for what you use, cached input is cheaper, and your balance does not expire. Pick a token package if you want a fixed quota for a set period." },
        { q: "What is a token package?", a: "A one-time purchase that gives you a fixed number of tokens (input + output, including cached input) for a set active period. You get a dedicated API key after payment, with no subscription and no auto-renewal." },
        { q: "Is it compatible with the OpenAI SDK?", a: "Yes. Point your OpenAI client to the 9inference base URL and use your 9inference API key. It works with the official openai SDK, LangChain, and other OpenAI-compatible tools." },
        { q: "How do I pay?", a: "With QRIS (Indonesian e-wallets and mobile banking) or your TOKS balance. 1 TOKS = Rp1,000. No credit card needed." },
        { q: "Which AI models are available?", a: `${brands}. The rates table on this page always shows the models that are on sale.` },
      ]
    : [
        { q: "Pilih Unlimited, bayar per token, atau paket token?", a: "Pilih Unlimited kalau ingin memakai satu model sepuasnya selama masa aktif. Pilih bayar per token kalau pemakaian tidak menentu: kamu hanya membayar yang dipakai, input dari cache lebih murah, dan saldo tidak kedaluwarsa. Pilih paket token kalau ingin kuota tetap untuk masa aktif tertentu." },
        { q: "Apa itu paket token?", a: "Pembelian sekali bayar yang memberi kamu sejumlah token (input + output, termasuk input dari cache) dengan masa aktif tertentu. API key khusus diberikan setelah pembayaran, tanpa langganan dan tanpa perpanjangan otomatis." },
        { q: "Apakah kompatibel dengan OpenAI SDK?", a: "Ya. Arahkan client OpenAI kamu ke base URL 9inference dan pakai API key 9inference. Bisa dipakai dengan SDK openai resmi, LangChain, dan alat lain yang kompatibel OpenAI." },
        { q: "Bagaimana cara bayarnya?", a: "Lewat QRIS (e-wallet dan mobile banking) atau saldo TOKS. 1 TOKS = Rp1.000. Tidak perlu kartu kredit." },
        { q: "Model AI apa saja yang tersedia?", a: `${brands}. Tabel tarif di halaman ini selalu menampilkan model yang sedang dijual.` },
      ];
  const faqJsonLd = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: FAQS.map((f) => ({
      "@type": "Question",
      name: f.q,
      acceptedAnswer: { "@type": "Answer", text: f.a },
    })),
  };

  const rates = [
    { label: "Cache", key: "cachedInputPricePerMillion" },
    { label: "Input", key: "inputPricePerMillion" },
    { label: "Output", key: "outputPricePerMillion" },
  ] as const;

  return (
    <div className="home-sky min-h-screen overflow-x-clip tabular-nums">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(faqJsonLd) }}
      />
      <LandingHeader isAuthed={isAuthed} />

      <main>
        {/* Pembuka: satu tawaran, satu tombol utama */}
        <section className="relative isolate overflow-hidden bg-[#c9defb]">
          <img src="/auth-panorama.webp" alt="" width="1051" height="1184" fetchPriority="high"
            className="absolute top-0 left-0 -z-10 h-[124%] w-full max-w-none object-cover object-[50%_36%]" />
          <div className="mx-auto min-h-[clamp(620px,60vw,960px)] max-w-[980px] px-5 pt-[clamp(108px,10.5vw,150px)] pb-[clamp(56px,6vw,84px)] text-center">
            <h1 className="text-[clamp(41px,7vw,90px)] leading-[0.94] font-semibold tracking-[-0.068em]">
              {headline[0]}<br />{headline[1]}
            </h1>
            <p className="mx-auto mt-5 max-w-[560px] text-[19px] leading-[1.4] font-medium">
              <span className="block text-balance">{intro[0]}</span>
              <span className="block text-balance">{intro[1]}</span>
            </p>
            <div className="mt-[26px] flex flex-wrap justify-center gap-2.5">
              {offer ? (
                <Link href={`/checkout/${offer.id}`} className={primary}>
                  {offer.available === 1
                    ? isEn ? "Take the last slot" : "Ambil slot terakhir"
                    : isEn ? `Take 1 of ${offer.available} slots` : `Ambil 1 dari ${offer.available} slot`}
                </Link>
              ) : (
                <Link href={isAuthed ? "/dashboard" : "/register"} className={primary}>
                  {isAuthed ? tc("openConsole") : tc("register")}
                </Link>
              )}
              <a href="#payg" className={secondary}>{offer ? (isEn ? "Pay per token" : "Bayar per token") : isEn ? "See prices" : "Lihat harga"}</a>
            </div>
            {active[0] && (
              <TokenStream
                isEn={isEn}
                modelName={modelDisplayName(active[0])}
                cachePrice={active[0].cachedInputPricePerMillion}
                inputPrice={active[0].inputPricePerMillion}
                outputPrice={active[0].outputPricePerMillion}
              />
            )}
          </div>
        </section>

        {/* Alat yang didukung */}
        <section aria-label={isEn ? "Supported tools" : "Alat yang didukung"}
          className={`${wrap} flex flex-wrap items-center justify-center gap-x-8 gap-y-4 py-7 text-base font-semibold`}>
          <span className="font-medium text-muted-foreground">{isEn ? "Works directly in" : "Langsung jalan di"}</span>
          {DIRECT_TOOLS.map((tool) => <Tool key={tool.name} {...tool} />)}
          <span className="font-medium text-muted-foreground">{isEn ? "Through 9router" : "Lewat 9router"}</span>
          {ROUTER_TOOLS.map((tool) => <Tool key={tool.name} {...tool} />)}
        </section>

        {/* Tiga cara bayar */}
        <section id="cara-bayar" className={`${wrap} scroll-mt-20 pt-5 pb-14 sm:pb-20`}>
          <h2 className={h2}>{isEn ? "Choose how to pay" : "Pilih cara bayarmu"}</h2>
          <div className="mt-6 flex flex-wrap gap-3.5 [&>article]:flex [&>article]:min-w-0 [&>article]:flex-col [&>article]:justify-between [&>article]:gap-8 [&>article]:rounded-3xl [&>article]:p-[26px]">
            {offer && (
              <article className="home-dark flex-[1.25_1_290px] bg-accent text-white">
                <div>
                  <h3 className="text-[22px] font-semibold tracking-[-0.035em]">Unlimited</h3>
                  <p className="mt-2 text-base leading-[1.45]">
                    {isEn
                      ? `Unlimited ${offerTitle} for ${offerTime}, ${offer.limit} concurrent ${offer.limit === 1 ? "request" : "requests"}.`
                      : `${offerTitle} sepuasnya selama ${offerTime}, ${offer.limit} request bersamaan.`}
                  </p>
                </div>
                <div className="flex flex-wrap items-end justify-between gap-3.5">
                  <div>
                    <p className="text-[clamp(40px,4vw,50px)] leading-none font-semibold tracking-[-0.06em]">{rp(offer.price)}</p>
                    <p className="mt-1.5 text-[15px] font-semibold">
                      {isEn ? `${offer.available} ${offer.available === 1 ? "slot" : "slots"} left` : `Sisa ${offer.available} slot`}
                    </p>
                  </div>
                  <Link href={`/checkout/${offer.id}`} className="inline-flex min-h-[50px] items-center rounded-xl bg-white px-[22px] text-base font-semibold text-[#0a1845] transition-colors hover:bg-[#dbe8ff]">
                    {isEn ? "Buy plan" : "Beli plan"}
                  </Link>
                </div>
                {unlimitedOffers.length > 1 && (
                  <Link href="/dashboard/beli-plan" className="-mt-3 text-[15px] font-medium underline underline-offset-4">
                    {isEn ? `See all ${unlimitedOffers.length} Unlimited plans` : `Lihat ${unlimitedOffers.length} Plan Unlimited`}
                  </Link>
                )}
              </article>
            )}
            {minInput !== null && minCache !== null && (
              <article className="flex-[1_1_290px] bg-white">
                <div>
                  <h3 className="text-[22px] font-semibold tracking-[-0.035em]">{isEn ? "Pay per token" : "Bayar per token"}</h3>
                  <p className="mt-2 text-base leading-[1.45] text-muted-foreground">
                    {isEn ? `${brands}. Your balance does not expire.` : `${brands}. Saldo tidak kedaluwarsa.`}
                  </p>
                </div>
                <div>
                  <dl className="flex flex-wrap gap-x-6 gap-y-2">
                    {[[isEn ? "Cache from" : "Cache mulai", minCache], [isEn ? "Input from" : "Input mulai", minInput]].map(([label, value]) => (
                      <div key={label}>
                        <dt className="text-sm text-muted-foreground">{label}</dt>
                        <dd className="mt-0.5 text-[28px] leading-tight font-semibold tracking-[-0.05em]">{rp(value as number)}</dd>
                      </div>
                    ))}
                  </dl>
                  <p className="mt-1.5 text-sm text-muted-foreground">{isEn ? "per 1 million tokens" : "per 1 juta token"}</p>
                  <a href="#payg" className="mt-4 inline-flex min-h-11 items-center text-base font-semibold text-accent underline underline-offset-4">{isEn ? "See all rates" : "Lihat semua tarif"}</a>
                </div>
              </article>
            )}
            {cheapest && (
              <article className="flex-[1_1_290px] bg-white">
                <div>
                  <h3 className="text-[22px] font-semibold tracking-[-0.035em]">{isEn ? "Token package" : "Paket token"}</h3>
                  <p className="mt-2 text-base leading-[1.45] text-muted-foreground">
                    {isEn
                      ? `A fixed quota with its own API key. ${million(cheapest.tokenQuota)} tokens for ${cheapest.durationDays} days.`
                      : `Kuota tetap dengan API key khusus. ${million(cheapest.tokenQuota)} token untuk ${cheapest.durationDays} hari.`}
                  </p>
                </div>
                <div>
                  <p className="text-sm text-muted-foreground">{isEn ? "From" : "Mulai"}</p>
                  <p className="text-[36px] leading-none font-semibold tracking-[-0.055em]">{rp(cheapest.price)}</p>
                  {largest && largest.tokenQuota > cheapest.tokenQuota && (
                    <p className="mt-2 text-[15px] text-muted-foreground">
                      {isEn ? `Other packages up to ${million(largest.tokenQuota)} tokens` : `Paket lain sampai ${million(largest.tokenQuota)} token`}
                    </p>
                  )}
                  <a href="#paket" className="mt-3 inline-flex min-h-11 items-center text-base font-semibold text-accent underline underline-offset-4">{isEn ? "See all packages" : "Lihat semua paket"}</a>
                </div>
              </article>
            )}
          </div>
        </section>

        {/* Tarif per model */}
        <section id="payg" className={`${wrap} scroll-mt-20 pb-14 sm:pb-20`}>
          <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-3">
            <h2 className={h2}>{isEn ? "Rates per model" : "Tarif per model"}</h2>
            <p className="text-base text-muted-foreground">{isEn ? "Price per 1 million tokens" : "Harga per 1 juta token"}</p>
          </div>
          {models.length ? (
            <ul className="mt-6 grid gap-2.5">
              {models.map((m) => {
                const brand = brandGroupOf(m.provider + " " + m.name + " " + m.modelId);
                return (
                  <li key={m.id} className="flex flex-wrap items-center gap-x-8 gap-y-4 rounded-3xl bg-white px-5 py-[18px] sm:px-[26px]">
                    <div className="flex min-w-0 flex-[1_1_300px] items-center gap-3.5">
                      <span aria-hidden className="grid size-11 shrink-0 place-items-center rounded-xl bg-[#e4efff]">
                        {brand ? <PackageBrandIcon group={brand} className="size-6 brightness-0" /> : m.provider.charAt(0)}
                      </span>
                      <div className="min-w-0">
                        <h3 className="text-[18px] leading-tight font-semibold tracking-[-0.03em] [overflow-wrap:anywhere]">
                          <Link href={`/models/${encodeURIComponent(m.modelId)}`} className="underline-offset-4 hover:underline">{modelDisplayName(m)}</Link>
                        </h3>
                        <p className="mt-1 text-[13px] text-muted-foreground [overflow-wrap:anywhere]">
                          <code className="font-mono">{m.modelId}</code>
                          {m.contextWindow && <> · {isEn ? "context" : "konteks"} {m.contextWindow}</>}
                          {m.maintenanceMode && <> · <strong className="text-foreground">{tc("maintenance")}</strong></>}
                        </p>
                      </div>
                    </div>
                    <dl className="grid w-full grid-cols-3 gap-3 sm:w-[430px]">
                      {rates.map(({ label, key }) => (
                        <div key={key} className="min-w-0">
                          <dt className="text-sm text-muted-foreground">{label}</dt>
                          <dd className="mt-0.5 text-[clamp(15px,4.8vw,26px)] leading-tight font-semibold tracking-[-0.05em]">{rp(m[key])}</dd>
                        </div>
                      ))}
                    </dl>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="mt-6 rounded-3xl bg-white p-8 text-center text-muted-foreground">{isEn ? "Prices are being updated." : "Harga sedang diperbarui."}</p>
          )}
          <p className="mt-4 max-w-[820px] text-sm leading-relaxed text-muted-foreground">{t("pricingTableNote")}</p>
          <div className="mt-5 flex flex-wrap gap-2.5">
            <Link href={isAuthed ? "/dashboard/wallet" : "/register"} className="inline-flex min-h-[52px] items-center rounded-xl bg-[#0a1845] px-6 text-base font-semibold text-white transition-colors hover:bg-accent">
              {isAuthed ? tc("topUp") : tc("register")}
            </Link>
            <Link href="/models" className="inline-flex min-h-[52px] items-center rounded-xl bg-white px-6 text-base font-semibold transition-colors hover:bg-[#dbe8ff]">{tc("viewAllModels")}</Link>
          </div>
        </section>

        {/* Semua paket token */}
        <section id="paket" className={`${wrap} scroll-mt-20 pb-14 sm:pb-20`}>
          <h2 className={h2}>{isEn ? "All token packages" : "Semua paket token"}</h2>
          <p className="mt-3 mb-6 max-w-[620px] text-[17px] leading-relaxed text-muted-foreground">
            {isEn
              ? "Pay once, no auto-renewal. The quota counts input and output, including cached input."
              : "Sekali bayar, tanpa perpanjangan otomatis. Kuota menghitung input dan output, termasuk input dari cache."}
          </p>
          <PackagePricing packages={landingPackages} groups={packageGroups} isEn={isEn} />
        </section>

        {/* Contoh kode */}
        {active[0] && (
          <section id="platform" className={`${wrap} grid scroll-mt-20 items-center gap-x-14 gap-y-8 pb-14 sm:pb-20 lg:grid-cols-[5fr_7fr]`}>
            <div>
              <h2 className={h2}>{isEn ? "Change two lines, keep the rest" : "Ganti dua baris, sisanya tetap"}</h2>
              <p className="mt-4 max-w-[440px] text-[17px] leading-relaxed text-muted-foreground">
                {isEn
                  ? "Already using the OpenAI SDK? Change the base URL and API key, then run it. This example uses a model that is available now."
                  : "Sudah pakai OpenAI SDK? Ganti base URL dan API key, lalu jalankan. Contoh ini memakai model yang tersedia sekarang."}
              </p>
            </div>
            <CodeTabs model={active[0].modelId} isEn={isEn} />
          </section>
        )}

        {/* FAQ */}
        <section className={`${wrap} grid gap-x-14 gap-y-6 pb-16 sm:pb-24 lg:grid-cols-[5fr_7fr]`}>
          <h2 className={h2}>{isEn ? "Common questions" : "Yang sering ditanyakan"}</h2>
          <div className="border-t">
            {FAQS.map((f) => (
              <details key={f.q} className="group border-b">
                <summary className="flex min-h-[60px] cursor-pointer list-none items-center justify-between gap-6 py-4 text-[17px] leading-snug font-semibold tracking-[-0.015em] [&::-webkit-details-marker]:hidden">
                  {f.q}
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden className="size-5 shrink-0 transition-transform group-open:rotate-45">
                    <path d="M12 5v14M5 12h14" />
                  </svg>
                </summary>
                <p className="max-w-[640px] pb-5 text-base leading-relaxed text-muted-foreground">{f.a}</p>
              </details>
            ))}
          </div>
        </section>
      </main>

      <footer className="home-dark bg-[#0a1845] pt-14 pb-24 text-white sm:pb-10">
        <div className={wrap}>
          <div className="flex flex-wrap items-end justify-between gap-6 border-b border-white/20! pb-10">
            <p className="text-[clamp(32px,5vw,60px)] leading-none font-semibold tracking-[-0.06em]">
              {startPrice === null
                ? isEn ? "Ready when you are" : "Mulai kapan saja"
                : isEn ? `Start from ${rp(startPrice)}` : `Mulai dari ${rp(startPrice)}`}
            </p>
            <Link href={isAuthed ? "/dashboard" : "/register"} className="inline-flex min-h-[56px] items-center rounded-2xl bg-white px-7 text-[17px] font-semibold text-[#0a1845] transition-colors hover:bg-[#dbe8ff]">
              {isAuthed ? tc("openConsole") : tc("register")}
            </Link>
          </div>
          <div className="grid gap-10 py-10 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <Link href="/" className="inline-flex items-center gap-2 text-[21px] font-semibold tracking-[-0.05em]">
                <BrandMark className="h-5 w-auto" accent="#6f9bff" />9inference
              </Link>
              <p className="mt-3 max-w-xs text-[15px] leading-relaxed text-[#c5d4f7]">{tf("tagline")}</p>
            </div>
            <FooterCol title={tf("product")} links={[
              { label: tf("aiModels"), href: "/models" },
              { label: tf("tokenPricing"), href: "/pricing" },
              { label: tc("blog"), href: "/blog" },
              { label: tf("status"), href: "/status" },
            ]} />
            <FooterCol title={tf("account")} links={[
              { label: tc("login"), href: "/login" },
              { label: tc("registerShort"), href: "/register" },
              { label: tc("topUp"), href: "/dashboard/wallet" },
              { label: tf("terms"), href: "/terms" },
            ]} />
            <FooterCol title={tf("learn")} links={[
              { label: tf("apiCheap"), href: "/blog/api-model-ai-murah-indonesia" },
              { label: tf("deepseekCheap"), href: "/blog/deepseek-api-murah-cara-pakai" },
              { label: tf("openaiAlt"), href: "/blog/alternatif-openai-api-murah" },
              { label: tf("payPerToken"), href: "/blog/bayar-per-token-vs-langganan" },
            ]} />
          </div>
          <p className="text-sm text-[#c5d4f7]">{tf("copyright", { year: new Date().getFullYear() })}</p>
        </div>
      </footer>

      <MobilePackageCta label={
        startPrice === null
          ? isEn ? "See payment options" : "Lihat pilihan bayar"
          : isEn ? `See options from ${rp(startPrice)}` : `Lihat pilihan mulai ${rp(startPrice)}`
      } />
    </div>
  );
}

function Tool({ name, logo }: { name: string; logo: string }) {
  return (
    <span className="flex items-center gap-2">
      <img src={logo} alt="" width="22" height="22" className="size-[22px] object-contain brightness-0" />
      {name}
    </span>
  );
}

function FooterCol({ title, links }: { title: string; links: { label: string; href: string }[] }) {
  return (
    <div>
      <h2 className="text-base font-semibold">{title}</h2>
      <ul className="mt-2">
        {links.map((l) => (
          <li key={l.href}>
            <Link href={l.href} className="inline-flex min-h-9 items-center text-[15px] text-[#c5d4f7] underline-offset-4 hover:text-white hover:underline">{l.label}</Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
