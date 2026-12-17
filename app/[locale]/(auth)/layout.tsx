import type { Metadata, Viewport } from "next";
import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { BrandMark } from "@/app/components/landing/brand-logo";
import { LanguageSwitcher } from "@/app/components/language-switcher";

export const metadata: Metadata = {
  robots: { index: false, follow: true },
};

export const viewport: Viewport = { colorScheme: "light", themeColor: "#ffffff" };

function Logo() {
  return (
    <Link href="/" className="inline-flex w-fit items-center gap-2 font-mono text-[17px] leading-none font-semibold tracking-[-0.06em] text-[#14152c] sm:text-[23px]">
      <BrandMark className="h-4 sm:h-5" />
      <span><span className="font-sans font-bold">9</span>inference</span>
    </Link>
  );
}

export default async function AuthLayout({ children }: { children: React.ReactNode }) {
  const t = await getTranslations("Auth");
  const tc = await getTranslations("Common");
  const footer = await getTranslations("Footer");

  return (
    <div className="grid min-h-svh bg-white tracking-[-0.018em] text-[#121323] [color-scheme:light] md:grid-cols-[49%_1fr] [&_a:hover]:underline [&_a]:underline-offset-4 [&_:focus-visible]:outline-blue-600">
      <aside className="my-3.5 ml-3.5 hidden flex-col rounded-[18px] bg-[#c8dcff] bg-[url('/auth-panorama.webp')] bg-cover bg-position-[68%_center] p-[4vw] md:flex">
        <Logo />
        <h2 className="mt-[min(10svh,7vw)] text-[min(4.6vw,8svh)] leading-[1.02] font-[580] tracking-[-0.065em] text-[#111b44]">
          {t("panelTitle1")}<br />
          {t("panelTitle2")}
        </h2>
        <p className="mt-auto text-[15px] drop-shadow-sm leading-relaxed text-white">
          {t("panelModels")}<br />
          {t("panelDesc")}
        </p>
      </aside>
      <div className="flex min-w-0 flex-col">
        <header className="flex min-h-16 items-center justify-end gap-3 px-4 text-[13px] font-medium text-[#555d70] sm:gap-6 sm:px-[3.5vw] md:min-h-[76px]">
          <div className="mr-auto flex md:hidden"><Logo /></div>
          <LanguageSwitcher compact light />
          <Link href="/" className="flex min-h-11 items-center gap-2 hover:text-[#183ad6]">
            <svg className="hidden size-4 sm:block" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden>
              <path d="M20 12H4m6-6-6 6 6 6" />
            </svg>
            {tc("home")}
          </Link>
        </header>
        <main className="flex flex-1 items-center justify-center px-5 py-5 max-[350px]:px-2.5 md:px-8">
          {children}
        </main>
        <footer className="flex min-h-14 items-center justify-center text-xs text-[#606574]">
          <Link className="py-3 hover:text-[#183ad6]" href="/terms">{footer("terms")}</Link>
        </footer>
      </div>
    </div>
  );
}
