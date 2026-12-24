"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { LanguageSwitcher } from "@/app/components/language-switcher";
import { BrandMark } from "@/app/components/landing/brand-logo";

const solid = "inline-flex min-h-11 items-center justify-center rounded-xl bg-[#0a1845] px-[18px] text-[15px] font-semibold text-white max-[359px]:px-3 max-[359px]:text-sm transition-colors hover:bg-accent";

/** Menyatu dengan langit di atas halaman, lalu menjadi putih saat digulir. */
export function LandingHeader({ isAuthed }: { isAuthed: boolean }) {
  const t = useTranslations();
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);

  const navLinks = [
    { label: t("Nav.packages"), href: "/#paket" },
    { label: t("Nav.models"), href: "/models" },
    { label: t("Nav.pricing"), href: "/pricing" },
    { label: t("Nav.blog"), href: "/blog" },
  ] as const;

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <header className={`fixed inset-x-0 top-0 z-50 transition-[background-color,box-shadow] duration-200 ${
      scrolled || open ? "bg-white shadow-[0_1px_0_0_var(--border)]" : ""
    }`}>
      <div className="mx-auto flex h-[72px] max-w-[1280px] items-center gap-3 px-5 sm:gap-5 lg:px-12">
        <Link href="/" aria-label={"9inference, " + t("Common.home")} className="flex shrink-0 items-center gap-2 text-[21px] font-semibold tracking-[-0.05em]">
          <BrandMark className="h-5 w-auto" accent="#2f5bff" />
          9inference
        </Link>
        <nav aria-label={t("Common.home")} className="ml-6 hidden items-center gap-6 text-[15px] font-medium lg:flex">
          {navLinks.map((l) => (
            <Link key={l.href} href={l.href} className="py-3 underline-offset-4 hover:underline">{l.label}</Link>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-3 sm:gap-4">
          <LanguageSwitcher compact light className="text-[#0a1845]! max-[430px]:hidden" />
          {isAuthed ? (
            <Link href="/dashboard" className={solid}>{t("Common.dashboard")}</Link>
          ) : (
            <>
              <Link href="/login" className="hidden min-h-11 items-center text-[15px] font-semibold underline-offset-4 hover:underline sm:inline-flex">{t("Common.login")}</Link>
              <Link href="/register" className={solid}>{t("Common.registerShort")}</Link>
            </>
          )}
          <button type="button" onClick={() => setOpen((v) => !v)} aria-label={t("Header.toggleMenu")} aria-expanded={open}
            className="-mr-2 grid size-11 place-items-center lg:hidden">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden className="size-6">
              <path d={open ? "m6 6 12 12M18 6 6 18" : "M4 8h16M4 16h16"} />
            </svg>
          </button>
        </div>
      </div>
      {open && (
        <nav aria-label={t("Header.toggleMenu")} className="border-t bg-white px-5 pt-1 pb-5 lg:hidden">
          {navLinks.map((l) => (
            <Link key={l.href} href={l.href} onClick={() => setOpen(false)} className="block border-b py-3.5 text-base font-medium">{l.label}</Link>
          ))}
          <LanguageSwitcher compact light className="my-2 h-11! w-fit text-base! text-[#0a1845]! min-[431px]:hidden" />
          {!isAuthed && (
            <Link href="/login" onClick={() => setOpen(false)} className="block py-3.5 text-base font-medium sm:hidden">{t("Common.login")}</Link>
          )}
        </nav>
      )}
    </header>
  );
}
