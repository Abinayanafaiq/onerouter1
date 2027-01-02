import type { Metadata, Viewport } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { FaqJsonLd } from "@/app/components/faq-json-ld";
import { LandingFooterLinks } from "@/app/components/landing/landing-footer";
import { LandingHeader } from "@/app/components/landing/landing-header";
import { PackageBrandIcon, brandGroupOf } from "@/app/components/package-brand-icon";
import { auth } from "@/app/lib/auth";
import { toModelCardData } from "@/app/lib/model-card-data";
import { modelDisplayName } from "@/app/lib/model-display-name";
import { getEnabledModels } from "@/app/lib/models";
import { getAllPackages } from "@/app/lib/packages";
import { modelName, packageModels } from "../dashboard/beli-paket/package-options";

export const viewport: Viewport = { colorScheme: "light", themeColor: "#a8cdff" };

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Meta" });
  return {
    title: t("pricingTitle"),
    description: t("pricingDescription"),
    alternates: {
      canonical: `/${locale}/pricing`,
      languages: { "id-ID": "/id/pricing", "en-US": "/en/pricing", "x-default": "/id/pricing" },
    },
    openGraph: {
      title: `${t("pricingTitle")} | 9inference`,
      description: t("pricingDescription"),
      url: `/${locale}/pricing`,
    },
    twitter: {
      card: "summary_large_image",
      title: `${t("pricingTitle")} | 9inference`,
      description: t("pricingDescription"),
    },
  };
}

const wrap = "mx-auto max-w-[1280px] px-5 lg:px-12";

const RATES = [
  { label: "Input", key: "inputPricePerMillion" },
  { label: "Cache", key: "cachedInputPricePerMillion" },
  { label: "Output", key: "outputPricePerMillion" },
] as const;

const FAQ_COUNT = 9;

/** Nama rapi dari model ID; ID yang tidak dikenali modelName() tetap dirapikan seadanya. */
function packageModelName(id: string) {
  const name = modelName(id);
  return name === id ? modelDisplayName({ name: id, modelId: id }) : name;
}

export default async function PricingPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("Pricing");
  const tc = await getTranslations("Common");
  const tt = await getTranslations("Terms");
  const lang = locale === "en" ? "en-US" : "id-ID";
  const nf = (n: number, digits = 0) => n.toLocaleString(lang, { maximumFractionDigits: digits });
  const rp = (n: number, digits = 4) => "Rp" + nf(n, digits);

  // Hanya READ (SELECT), tidak ada penulisan ke database di halaman ini.
  const [session, enabledModels, allPackages] = await Promise.all([auth(), getEnabledModels(), getAllPackages()]);
  const models = enabledModels.map(toModelCardData);

  // Paket yang stoknya habis tidak ditampilkan. Sisanya dikelompokkan per model dari
  // yang termurah, Token Pass dipisah karena punya batas request bersamaan.
  const inStock = allPackages.filter((p) => p.stock > 0).sort((a, b) => a.price - b.price);
  const groups = [
    ...packageModels(inStock.filter((p) => !p.concurrency)).map((g) => ({ ...g, pass: false })),
    ...packageModels(inStock.filter((p) => p.concurrency)).map((g) => ({ ...g, pass: true })),
  ].map((g) => {
    const title = g.allowedModels.map(packageModelName).join(", ") || t("allModels");
    return { ...g, title: g.pass ? `Token Pass, ${title.replace(/ pass$/i, "")}` : title };
  });
  // Syarat yang berlaku untuk semua paket cukup ditulis sekali di atas daftar.
  const allAgentic = inStock.length > 0 && inStock.every((p) => p.agentic);

  const faqs = Array.from({ length: FAQ_COUNT }, (_, i) => ({ q: t(`faq${i + 1}Q`), a: t(`faq${i + 1}A`) }));

  return (
    <div className="home-sky min-h-screen overflow-x-clip tabular-nums">
      <FaqJsonLd faqs={faqs} />
      <LandingHeader isAuthed={!!session?.user} />

      <section className="relative isolate min-h-[500px] overflow-hidden bg-[#a8cdff]">
        <img src="/auth-panorama.webp" alt="" width="1051" height="1184" fetchPriority="high"
          className="absolute top-0 left-0 -z-10 h-[140%] w-full max-w-none object-cover object-[50%_44%] sm:h-full" />
        <div className={`${wrap} pt-[116px] pb-[190px]`}>
          <h1 className="text-[clamp(42px,6vw,76px)] leading-[0.98] font-semibold tracking-[-0.062em]">{t("title")}</h1>
          <p className="mt-[18px] max-w-[520px] text-[19px] leading-[1.4] font-medium">{t("subtitle")}</p>
        </div>
      </section>

      <main className={`${wrap} relative -mt-[170px] pb-20`}>
        <div className="grid gap-5 lg:grid-cols-2">
          {/* Bayar per token */}
          <section id="payg" aria-labelledby="payg-title" className="flex min-w-0 scroll-mt-24 flex-col rounded-[28px] bg-white p-6 sm:p-[34px]">
            <h2 id="payg-title" className="text-[32px] leading-[1.05] font-semibold tracking-[-0.05em]">{t("paygTitle")}</h2>
            <p className="mt-2.5 mb-5 max-w-[420px] text-base leading-normal text-muted-foreground">{t("paygDesc")}</p>
            {models.length ? (
              <ul>
                {models.map((m) => {
                  const brand = brandGroupOf(m.provider + " " + m.name + " " + m.modelId);
                  return (
                    <li key={m.id} className="border-t border-[#d5e2f8]! py-4">
                      <h3 className="flex items-center gap-2.5 text-[17px] leading-tight font-semibold tracking-[-0.03em]">
                        {brand && <PackageBrandIcon group={brand} className="size-5 shrink-0 brightness-0" />}
                        <Link href={`/models/${encodeURIComponent(m.modelId)}`} className="underline-offset-4 [overflow-wrap:anywhere] hover:text-accent hover:underline">
                          {modelDisplayName(m)}
                        </Link>
                        {m.maintenanceMode && <span className="shrink-0 rounded-lg bg-[#e4efff] px-2 py-1 text-[13px] tracking-normal">{tc("maintenance")}</span>}
                      </h3>
                      <dl className="mt-2.5 grid grid-cols-3 gap-2.5">
                        {RATES.map(({ label, key }) => (
                          <div key={key} className="min-w-0">
                            <dt className="text-sm text-muted-foreground">{label}</dt>
                            <dd className="mt-0.5 text-[clamp(16px,5vw,20px)] leading-tight font-semibold tracking-[-0.045em]">{rp(m[key])}</dd>
                          </div>
                        ))}
                      </dl>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="border-t border-[#d5e2f8]! py-6 text-muted-foreground">{t("noModels")}</p>
            )}
            <div className="mt-auto flex flex-wrap items-center justify-between gap-3.5 pt-4">
              <span className="text-[15px] text-muted-foreground">{t("perMillionNote")}</span>
              <Link href="/dashboard/wallet" className="inline-flex min-h-[52px] items-center rounded-[14px] bg-[#0a1845] px-6 text-base font-semibold text-white transition-colors hover:bg-accent">
                {tc("topUp")}
              </Link>
            </div>
          </section>

          {/* Paket token */}
          <section id="paket" aria-labelledby="paket-title" className={`home-dark flex min-w-0 scroll-mt-24 flex-col rounded-[28px] bg-[#0a1845] p-6 text-white sm:p-[34px] ${groups.length ? "" : "self-start"}`}>
            <h2 id="paket-title" className="text-[32px] leading-[1.05] font-semibold tracking-[-0.05em]">{t("packagesTitle")}</h2>
            <p className="mt-2.5 mb-5 max-w-[440px] text-base leading-normal text-[#c5d4f7]">
              {t("packagesDesc")}{allAgentic && ` ${t("agenticOnly")}.`}
            </p>
            {groups.length === 0 && <p className="border-t border-[#2a3c78]! py-6 text-[#c5d4f7]">{t("packagesEmpty")}</p>}
            {/* name yang sama membuat hanya satu model terbuka, jadi tinggi kartu tetap wajar. */}
            {groups.map((g, i) => (
              <details key={`${g.pass}${g.key}`} name="paket" open={i === 0} className="group border-t border-[#2a3c78]!">
                <summary className="flex min-h-16 cursor-pointer list-none items-center gap-3 py-2.5 [&::-webkit-details-marker]:hidden">
                  <span className="min-w-0 flex-1">
                    <strong className="block text-[17px] leading-tight font-semibold tracking-[-0.03em] [overflow-wrap:anywhere]">{g.title}</strong>
                    <span className="text-[15px] text-[#c5d4f7]">{t("from", { price: rp(g.options[0].pkg.price) })}</span>
                  </span>
                  <PlusIcon />
                </summary>
                <ul className="pb-3">
                  {g.options.map(({ pkg, perMillion }) => {
                    const quota = Number(pkg.tokenQuota) >= 1_000_000
                      ? t("quotaMillion", { value: nf(Number(pkg.tokenQuota) / 1_000_000, 1) })
                      : t("quotaTokens", { value: nf(Number(pkg.tokenQuota)) });
                    const details = [
                      pkg.durationDays === 1 ? t("durationDay") : t("duration", { days: pkg.durationDays }),
                      perMillion !== null && t("unitPrice", { price: rp(perMillion, 0) }),
                      pkg.concurrency && t("concurrency", { count: pkg.concurrency }),
                    ].filter(Boolean).join(", ");
                    return (
                      <li key={pkg.id} className="flex flex-wrap items-center gap-x-3.5 gap-y-2 py-2.5">
                        <div className="min-w-0 flex-[1_1_110px]">
                          <p className="text-xl leading-tight font-semibold tracking-[-0.04em]">
                            {quota}
                            {pkg.isPromo && <span className="ml-2 inline-block rounded-md bg-[#9dbcff] px-1.5 py-0.5 align-[3px] text-xs tracking-normal text-[#0a1845]">Promo</span>}
                          </p>
                          <p className="text-[15px] leading-snug text-[#c5d4f7]">{details}</p>
                          {pkg.agentic && !allAgentic && <p className="text-[15px] leading-snug text-[#c5d4f7]">{t("agenticOnly")}</p>}
                          {pkg.stock <= 5 && <p className="text-[15px] leading-snug font-semibold">{t("stockLow", { count: nf(pkg.stock) })}</p>}
                        </div>
                        <strong className="text-xl font-semibold tracking-[-0.04em]">{rp(pkg.price)}</strong>
                        <Link href={`/checkout/${pkg.id}`} aria-label={t("buyLabel", { quota, model: g.title })}
                          className="inline-flex min-h-11 items-center rounded-xl bg-white px-[18px] text-[15px] font-semibold text-[#0a1845] transition-colors hover:bg-[#dbe8ff]">
                          {t("buy")}
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </details>
            ))}
            {groups.length > 0 && <p className="mt-auto pt-5 text-[15px] leading-normal text-[#c5d4f7]">{t("packagesFootnote")}</p>}
          </section>
        </div>

        <div className="mt-5 space-y-1.5 text-[15px] leading-normal text-muted-foreground [&_a]:text-foreground [&_a]:underline [&_a]:underline-offset-4">
          <p>{t("toksRate")}</p>
          <p>
            {t.rich("catalogNote", {
              catalog: (chunks) => <Link href="/models">{chunks}</Link>,
              guide: (chunks) => <Link href="/blog/api-model-ai-murah-indonesia">{chunks}</Link>,
            })}
          </p>
          <p>{tt.rich("agreePurchase", { link: (chunks) => <Link href="/terms">{chunks}</Link> })}</p>
        </div>

        {/* FAQ */}
        <section className="mt-20 grid gap-x-14 gap-y-6 lg:grid-cols-[4fr_8fr]">
          <h2 className="text-[clamp(30px,4vw,46px)] leading-[1.04] font-semibold tracking-[-0.055em] text-balance">{t("faqHeadline")}</h2>
          <div className="border-t">
            {faqs.map((f, i) => (
              <details key={f.q} open={i === 0} className="group border-b">
                <summary className="flex min-h-[60px] cursor-pointer list-none items-center justify-between gap-6 py-4 text-[17px] leading-snug font-semibold tracking-[-0.015em] [&::-webkit-details-marker]:hidden">
                  {f.q}
                  <PlusIcon />
                </summary>
                <p className="max-w-[640px] pb-5 text-base leading-relaxed text-muted-foreground">{f.a}</p>
              </details>
            ))}
          </div>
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

function PlusIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden className="size-5 shrink-0 transition-transform group-open:rotate-45">
      <path d="M12 5v14M5 12h14" />
    </svg>
  );
}
