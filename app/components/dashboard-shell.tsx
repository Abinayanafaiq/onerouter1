"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Link, usePathname } from "@/i18n/navigation";
import { CreditBadge } from "@/app/components/credit-badge";
import { LanguageSwitcher } from "@/app/components/language-switcher";
import {
  AnnouncementBell,
  UnreadBadge,
  useUnreadAnnouncements,
} from "@/app/components/announcement-bell";

type NavItem = {
  label: string;
  href: string;
  icon: React.ReactNode;
  badge?: string;
  /** Jumlah item belum dibaca — tampil sebagai badge merah. */
  unread?: number;
};

const NAV_MAIN_DEFS = [
  {
    key: "overview" as const,
    href: "/dashboard",
    icon: (
      <svg viewBox="0 0 24 24" fill="none" className="h-[18px] w-[18px]">
        <path d="M3 13h8V3H3v10Zm0 8h8v-6H3v6Zm10 0h8V11h-8v10Zm0-18v6h8V3h-8Z" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    ),
  },
  {
    key: "announcements" as const,
    href: "/dashboard/pengumuman",
    icon: (
      <svg viewBox="0 0 24 24" fill="none" className="h-[18px] w-[18px]">
        <path d="M3 11v2a1 1 0 0 0 1 1h2l5 4V6L6 10H4a1 1 0 0 0-1 1Zm13-3a5 5 0 0 1 0 8m2.5-10.5a8.5 8.5 0 0 1 0 13" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    ),
  },
  {
    key: "playground" as const,
    href: "/dashboard/chat",
    icon: (
      <svg viewBox="0 0 24 24" fill="none" className="h-[18px] w-[18px]">
        <path d="M8 10h8M8 14h5M21 12a8.5 8.5 0 0 1-11.8 7.8L4 21l1.2-5.2A8.5 8.5 0 1 1 21 12Z" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    ),
  },
  {
    key: "apiKeys" as const,
    href: "/dashboard/api-keys",
    icon: (
      <svg viewBox="0 0 24 24" fill="none" className="h-[18px] w-[18px]">
        <path d="m15.5 7.5 1-1m2-2 1-1m-4 4a4.95 4.95 0 0 1 0 7L13 13m4.5-4.5a4.95 4.95 0 0 0-7 0L4 15v5h5l6.5-6.5m-2-2 2 2" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    ),
  },
  {
    key: "models" as const,
    href: "/dashboard/models",
    icon: (
      <svg viewBox="0 0 24 24" fill="none" className="h-[18px] w-[18px]">
        <path d="M12 2 2 7l10 5 10-5-10-5ZM2 17l10 5 10-5M2 12l10 5 10-5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    ),
  },
  {
    key: "usage" as const,
    href: "/dashboard/usage",
    icon: (
      <svg viewBox="0 0 24 24" fill="none" className="h-[18px] w-[18px]">
        <path d="M3 3v18h18M7 14l3-4 3 3 5-7" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    ),
  },
];

const NAV_BILLING_DEFS = [
  {
    key: "buyPackage" as const,
    href: "/dashboard/beli-paket",
    icon: (
      <svg viewBox="0 0 24 24" fill="none" className="h-[18px] w-[18px]">
        <path d="M3 4h2l2.4 11.2a1.5 1.5 0 0 0 1.5 1.2h8.2a1.5 1.5 0 0 0 1.5-1.2L20 8H6" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx="10" cy="20" r="1.3" stroke="currentColor" strokeWidth="1.4" />
        <circle cx="17" cy="20" r="1.3" stroke="currentColor" strokeWidth="1.4" />
      </svg>
    ),
  },
  {
    key: "promoPackages" as const,
    href: "/dashboard/paket-promo",
    icon: (
      <svg viewBox="0 0 24 24" fill="none" className="h-[18px] w-[18px]">
        <path d="M12 3 3 12l9 9 9-9-9-9ZM8.5 8.5h.01M15.5 15.5h.01M8 16l8-8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    ),
  },
  {
    key: "tokenPass" as const,
    href: "/dashboard/token-pass",
    icon: (
      <svg viewBox="0 0 24 24" fill="none" className="h-[18px] w-[18px]">
        <path d="M3 7.5A1.5 1.5 0 0 1 4.5 6h15A1.5 1.5 0 0 1 21 7.5V10a2 2 0 0 0 0 4v2.5a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 16.5V14a2 2 0 0 0 0-4V7.5ZM14.5 6v2.5M14.5 11v2M14.5 15.5V18" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    ),
  },
  {
    key: "buyPlan" as const,
    href: "/dashboard/beli-plan",
    icon: (
      <svg viewBox="0 0 24 24" fill="none" className="h-[18px] w-[18px]">
        <path d="m12 3 2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.4 6.8 19.1l1-5.8-4.3-4.1 5.9-.9L12 3Z" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
      </svg>
    ),
  },
  {
    key: "packages" as const,
    href: "/dashboard/packages",
    icon: (
      <svg viewBox="0 0 24 24" fill="none" className="h-[18px] w-[18px]">
        <path d="M4 7.5 12 3l8 4.5v9L12 21l-8-4.5v-9ZM4 7.5l8 4.5 8-4.5M12 12v9" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
      </svg>
    ),
  },
  {
    key: "billing" as const,
    href: "/dashboard/wallet",
    icon: (
      <svg viewBox="0 0 24 24" fill="none" className="h-[18px] w-[18px]">
        <rect x="2" y="5" width="20" height="14" rx="2.5" stroke="currentColor" strokeWidth="1.6" />
        <path d="M2 10h20M6 15h4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      </svg>
    ),
  },
];

const NAV_SECONDARY_DEFS = [
  {
    key: "documentation" as const,
    href: "/dashboard/docs",
    icon: (
      <svg viewBox="0 0 24 24" fill="none" className="h-[18px] w-[18px]">
        <path d="M4 4a2 2 0 0 1 2-2h7l5 5v13a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4Zm9-2v5h5M8 13h8M8 17h6" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    ),
  },
  {
    key: "settings" as const,
    href: "/dashboard/settings",
    icon: (
      <svg viewBox="0 0 24 24" fill="none" className="h-[18px] w-[18px]">
        <path d="M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z" stroke="currentColor" strokeWidth="1.6" />
        <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-2.82 1.17V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    ),
  },
];

function isActive(pathname: string, href: string): boolean {
  if (href === "/dashboard") return pathname === "/dashboard";
  return pathname === href || pathname.startsWith(href + "/");
}

function initials(name: string): string {
  const parts = name.trim().split(/[\s@.]+/).filter(Boolean);
  if (parts.length === 0) return "U";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

function DashboardLogo({ compact = false }: { compact?: boolean }) {
  return (
    <span className={`inline-flex items-center text-white ${compact ? "gap-1.5 text-base" : "gap-2.5 text-[21px]"}`}>
      <svg viewBox="0 0 29 29" className={compact ? "size-[18px]" : "size-6"} aria-hidden="true">
        {Array.from({ length: 9 }, (_, i) => (
          <rect
            key={i}
            x={i === 2 ? 22 : (i % 3) * 10}
            y={i === 2 ? 0 : Math.floor(i / 3) * 10 + 2}
            width="7" height="7" rx="1.3"
            fill={i === 2 ? "#fff3e6" : "#ffae77"}
          />
        ))}
      </svg>
      <span className={`font-mono font-semibold tracking-[-0.055em] ${compact ? "@max-[118px]:hidden" : ""}`}>
        <span className="font-sans">9</span>inference
      </span>
    </span>
  );
}

function NavList({
  items,
  pathname,
  onNavigate,
}: {
  items: NavItem[];
  pathname: string;
  onNavigate?: () => void;
}) {
  return (
    <nav className="space-y-0.5">
      {items.map((item) => {
        const active = isActive(pathname, item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={onNavigate}
            aria-current={active ? "page" : undefined}
            className={`group flex items-center gap-3 rounded-lg px-3 py-2 text-[13px] font-medium transition-colors ${
              active
                ? "bg-[#ffab74]/10 text-[#ffc198]"
                : "text-stone-300 hover:text-white hover:bg-white/[0.04]"
            }`}
          >
            <span className={active ? "text-[#ffae77]" : "text-stone-400 group-hover:text-white"}>
              {item.icon}
            </span>
            <span className="truncate">{item.label}</span>
            {!!item.unread && <UnreadBadge count={item.unread} className="ml-auto" />}
            {item.badge && (
              <span className="ml-auto shrink-0 rounded-full bg-[#ffab74]/15 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-[#ffc198]">
                {item.badge}
              </span>
            )}
          </Link>
        );
      })}
    </nav>
  );
}

export function DashboardShell({
  children,
  userEmail,
  userName,
  initialToks,
  telegramGroupUrl,
  recentAnnouncementTimes,
  unlimitedSlots,
  signOutAction,
}: {
  children: React.ReactNode;
  userEmail: string;
  userName: string;
  initialToks: number;
  telegramGroupUrl: string | null;
  recentAnnouncementTimes: string[];
  /** Jumlah slot Unlimited yang bisa dibeli akun ini. 0 = tanpa badge. */
  unlimitedSlots: number;
  signOutAction: () => Promise<void>;
}) {
  const t = useTranslations("Dashboard");
  const common = useTranslations("Common");
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const unreadAnnouncements = useUnreadAnnouncements(recentAnnouncementTimes);

  const navMain: NavItem[] = NAV_MAIN_DEFS.map((d) => ({
    label: t(d.key),
    href: d.href,
    icon: d.icon,
    unread: d.key === "announcements" ? unreadAnnouncements : undefined,
  }));
  const navSecondary: NavItem[] = NAV_SECONDARY_DEFS.map((d) => ({
    label: t(d.key),
    href: d.href,
    icon: d.icon,
  }));

  return (
    <div className="relative min-h-screen bg-background text-foreground">
      {/* Ambient background glow */}
      <div
        className="pointer-events-none fixed inset-0 z-0"
        style={{
          background:
            "radial-gradient(60% 40% at 12% -5%, rgba(0,255,136,0.06) 0%, transparent 60%), radial-gradient(50% 40% at 100% -5%, rgba(99,102,241,0.06) 0%, transparent 55%)",
        }}
      />

      {/* Sidebar (desktop) */}
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-60 flex-col border-r border-white/[0.06] bg-[#101011] lg:flex">
        <SidebarContent
          pathname={pathname}
          userName={userName}
          userEmail={userEmail}
          telegramGroupUrl={telegramGroupUrl}
          signOutAction={signOutAction}
          unlimitedSlots={unlimitedSlots}
          navMain={navMain}
          navSecondary={navSecondary}
          systemsOk={t("systemsOk")}
          systemsDetail={t("systemsDetail")}
          signOutLabel={t("signOut")}
        />
      </aside>

      {/* Sidebar (mobile slide-over) */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div
            className="absolute inset-0 bg-black/60 backdrop-blur-sm"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="absolute inset-y-0 left-0 flex w-64 flex-col border-r border-white/10 bg-[#101011] animate-fade-up">
            <SidebarContent
              pathname={pathname}
              userName={userName}
              userEmail={userEmail}
              telegramGroupUrl={telegramGroupUrl}
              signOutAction={signOutAction}
              onNavigate={() => setMobileOpen(false)}
              unlimitedSlots={unlimitedSlots}
              navMain={navMain}
              navSecondary={navSecondary}
              systemsOk={t("systemsOk")}
              systemsDetail={t("systemsDetail")}
              signOutLabel={t("signOut")}
            />
          </aside>
        </div>
      )}

      {/* Main column */}
      <div className="relative z-10 lg:pl-60">
        {/* Topbar */}
        <header className="sticky top-0 z-30 flex h-16 items-center gap-2 border-b border-white/[0.08] bg-[#161514] px-3 sm:gap-4 sm:px-6">
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            className="focus-ring -ml-1.5 inline-flex size-9 shrink-0 items-center justify-center rounded-lg text-stone-300 hover:bg-white/5 hover:text-white lg:hidden"
            aria-label={t("openMenu")}
          >
            <svg viewBox="0 0 24 24" fill="none" className="size-5" aria-hidden="true">
              <path d="M4 6h16M4 12h16M4 18h16" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
            </svg>
          </button>
          <div className="@container min-w-5 flex-1 lg:hidden">
            <Link href="/dashboard" aria-label="9inference" className="focus-ring flex min-h-10 w-fit items-center rounded">
              <DashboardLogo compact />
            </Link>
          </div>

          <div className="hidden flex-col gap-0.5 lg:flex">
            <span className="text-sm font-semibold tracking-tight">{t("workspace")}</span>
            <span className="flex items-center gap-1.5 text-xs text-stone-300">
              <span className="size-1.5 rounded-full bg-[#ff9c60]" />
              {t("productionBadge")}
            </span>
          </div>

          <div className="ml-auto flex items-center gap-2 sm:gap-4">
            <CreditBadge initialToks={initialToks} />
            <Link
              href="/dashboard/wallet#topup"
              className="focus-ring hidden h-9 items-center rounded-lg bg-[#ffae77] px-3.5 text-[13px] font-semibold text-[#231508] transition-colors hover:bg-[#ffc396] sm:inline-flex"
            >
              {common("topUp")}
            </Link>
            <div className="hidden items-center gap-4 sm:flex">
              <span className="h-5 w-px bg-white/15" />
              <LanguageSwitcher compact />
            </div>

            {/* Notifications */}
            <AnnouncementBell
              unread={unreadAnnouncements}
              label={t("notifications")}
              unreadLabel={t("unreadAnnouncements", { count: unreadAnnouncements })}
            />

            {/* Profile */}
            <div
              className="relative"
              onKeyDown={(event) => {
                if (event.key === "Escape" && profileOpen) {
                  setProfileOpen(false);
                  event.currentTarget.querySelector("button")?.focus();
                }
              }}
            >
              <button
                type="button"
                onClick={() => setProfileOpen((v) => !v)}
                aria-label={t("profile")}
                aria-expanded={profileOpen}
                className="focus-ring flex h-10 items-center gap-2 rounded-lg text-stone-400 hover:text-white"
              >
                <span className="grid size-8 place-items-center rounded-lg border border-[#51453b] bg-[#35312e] text-xs font-semibold text-[#ffd7b9] sm:size-[34px]">
                  {initials(userName)}
                </span>
                <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={`hidden size-3.5 sm:block ${profileOpen ? "rotate-180" : ""}`}>
                  <path d="m6 9 6 6 6-6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </button>
              {profileOpen && (
                <>
                  <div className="fixed inset-0 z-10" onClick={() => setProfileOpen(false)} />
                  <div className="absolute right-0 z-20 mt-2 w-64 overflow-hidden rounded-xl border border-white/10 bg-[#161514] shadow-2xl animate-fade-up">
                    <div className="border-b border-white/[0.06] px-3 py-3">
                      <div className="truncate text-xs font-medium text-foreground">{userName}</div>
                      <div className="mt-1 text-xs text-stone-400 [overflow-wrap:anywhere]">{userEmail}</div>
                    </div>
                    <div className="flex items-center justify-between border-b border-white/[0.06] px-3 py-2 text-xs sm:hidden">
                      {common("language")}
                      <LanguageSwitcher />
                    </div>
                    <div className="p-1.5 sm:hidden">
                      <Link
                        href="/dashboard/wallet#topup"
                        onClick={() => setProfileOpen(false)}
                        className="block rounded-lg bg-[#ffae77] px-2.5 py-2 text-center text-xs font-semibold text-[#231508]"
                      >
                        {common("topUp")}
                      </Link>
                    </div>
                    <div className="p-1.5">
                      <Link
                        href="/dashboard/settings"
                        onClick={() => setProfileOpen(false)}
                        className="block rounded-lg px-2.5 py-2 text-xs text-muted-foreground transition hover:bg-white/[0.04] hover:text-foreground"
                      >
                        {t("accountSettings")}
                      </Link>
                      <a
                        href="/dashboard/docs"
                        onClick={() => setProfileOpen(false)}
                        className="block rounded-lg px-2.5 py-2 text-xs text-muted-foreground transition hover:bg-white/[0.04] hover:text-foreground"
                      >
                        {t("apiDocs")}
                      </a>
                      <form action={signOutAction}>
                        <button
                          type="submit"
                          className="block w-full rounded-lg px-2.5 py-2 text-left text-xs text-red-400 transition hover:bg-red-500/10"
                        >
                          {t("signOut")}
                        </button>
                      </form>
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        </header>

        {/* Page content */}
        <main className="px-4 py-6 sm:px-6 sm:py-8">{children}</main>
      </div>
    </div>
  );
}

function SidebarContent({
  pathname,
  userName,
  userEmail,
  telegramGroupUrl,
  signOutAction,
  onNavigate,
  unlimitedSlots,
  navMain,
  navSecondary,
  systemsOk,
  systemsDetail,
  signOutLabel,
}: {
  pathname: string;
  userName: string;
  userEmail: string;
  telegramGroupUrl: string | null;
  signOutAction: () => Promise<void>;
  onNavigate?: () => void;
  unlimitedSlots: number;
  navMain: NavItem[];
  navSecondary: NavItem[];
  systemsOk: string;
  systemsDetail: string;
  signOutLabel: string;
}) {
  const t = useTranslations("Dashboard");
  const navBilling: NavItem[] = NAV_BILLING_DEFS.map((item) => ({
    label: t(item.key),
    href: item.href,
    icon: item.icon,
    badge: item.key === "buyPlan" && unlimitedSlots > 0 ? t("slots", { count: unlimitedSlots }) : undefined,
  }));
  return (
    <>
      {/* Brand */}
      <div className="flex h-16 shrink-0 items-center border-b border-white/[0.08] bg-[#161514] px-6">
        <Link href="/dashboard" onClick={onNavigate} aria-label="9inference" className="focus-ring inline-flex items-center rounded">
          <DashboardLogo />
        </Link>
      </div>

      {/* Nav */}
      <div className="flex-1 overflow-y-auto px-3 py-5">
        <div className="mb-2 px-3 text-xs font-medium text-stone-400">
          {t("platform")}
        </div>
        <NavList items={navMain} pathname={pathname} onNavigate={onNavigate} />

        <div className="mx-3 mt-4 mb-2 border-t border-white/[0.08] pt-4 text-xs font-medium text-stone-400">
          {t("packagesAndBilling")}
        </div>
        <NavList items={navBilling} pathname={pathname} onNavigate={onNavigate} />

        <div className="mx-3 mt-4 mb-2 border-t border-white/[0.08] pt-4 text-xs font-medium text-stone-400">
          {t("resources")}
        </div>
        <NavList items={navSecondary} pathname={pathname} onNavigate={onNavigate} />

        {telegramGroupUrl && (
          <div className="mt-4 px-3">
            <a
              href={telegramGroupUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-2 rounded-lg border border-white/[0.08] bg-white/[0.03] px-3 py-2.5 text-[12px] font-medium text-foreground transition hover:border-white/20 hover:bg-white/[0.06]"
            >
              <svg viewBox="0 0 24 24" fill="none" className="h-[18px] w-[18px] text-[#ffae77]">
                <path d="m21.5 4.5-3 15a1.5 1.5 0 0 1-2.2 1L11 17l-2.5 2.5a.8.8 0 0 1-1.4-.6V15l9-8-11 7L2 12.5a1 1 0 0 1 .1-1.9l18.5-7a1 1 0 0 1 1 1Z" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
              </svg>
              <span>{t("telegramGroup")}</span>
              <svg viewBox="0 0 24 24" fill="none" className="ml-auto h-3.5 w-3.5 text-muted-foreground">
                <path d="M7 17 17 7M7 7h10v10" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </a>
          </div>
        )}
      </div>

      {/* Status footer */}
      <div title={systemsDetail} className="flex items-center gap-2.5 border-t border-white/[0.06] px-6 py-4 text-xs text-stone-400">
        <span className="size-1.5 shrink-0 rounded-full bg-emerald-300" />
        {systemsOk}
      </div>
    </>
  );
}
