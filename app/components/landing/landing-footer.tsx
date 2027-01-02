import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { BrandMark } from "@/app/components/landing/brand-logo";

/** Kolom tautan dan hak cipta untuk halaman bertema langit biru. Dipakai di dalam footer .home-dark. */
export async function LandingFooterLinks() {
  const tf = await getTranslations("Footer");
  const tc = await getTranslations("Common");

  return (
    <>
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
    </>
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
