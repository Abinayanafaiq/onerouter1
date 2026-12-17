"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";

export const authInputClass =
  "h-[46px] w-full rounded-[9px] border-[1px] border-solid border-[#d6d9e2] bg-white px-3.5 text-base sm:text-sm text-[#121323] placeholder:text-[#667085] shadow-[0_2px_4px_#1118270d] transition-[box-shadow,border-color] hover:border-slate-400 focus:border-[#2045dc] focus:ring-3 focus:ring-blue-100 focus:outline-none";

export const authLabelClass = "mb-2 block text-[13px] font-medium";

export const authCodeClass =
  `${authInputClass} text-center font-mono tracking-[0.4em] !text-xl placeholder:text-sm placeholder:tracking-normal`;

export function AuthShell({
  title,
  subtitle,
  children,
  footer,
}: {
  title: string;
  subtitle: React.ReactNode;
  children: React.ReactNode;
  footer?: React.ReactNode;
}) {
  return (
    <div className="w-full max-w-[380px] [overflow-wrap:anywhere] [&_a]:font-medium [&_a]:text-[#2045dc]">
      <h1 className="text-[30px] leading-[1.17] font-semibold tracking-[-0.052em] sm:text-[34px]">
        {title}
      </h1>
      <p className="mt-2 mb-6 text-sm text-[#606574]" aria-live="polite">{subtitle}</p>
      {children}
      {footer && <div className="mt-5 text-center text-sm text-[#606574]">{footer}</div>}
    </div>
  );
}

const fieldIconClass =
  "pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[#606574] transition-colors group-focus-within:text-[#2045dc]";

type InputProps = React.InputHTMLAttributes<HTMLInputElement>;

/** Input dengan ikon di kiri (mail / user). Atribut input diteruskan apa adanya. */
export function AuthInput({
  icon,
  className = "",
  ...props
}: InputProps & { icon: "mail" | "user" | "key" }) {
  return (
    <div className="group relative">
      <span className={fieldIconClass}>{ICONS[icon]}</span>
      <input {...props} className={`${authInputClass} pl-10 ${className}`} />
    </div>
  );
}

/** Input password dengan ikon gembok + tombol tampilkan/sembunyikan. */
export function PasswordInput({ className = "", ...props }: Omit<InputProps, "type">) {
  const t = useTranslations("Auth");
  const [visible, setVisible] = useState(false);
  return (
    <div className="group relative">
      <span className={fieldIconClass}>{ICONS.lock}</span>
      <input
        {...props}
        type={visible ? "text" : "password"}
        className={`${authInputClass} pl-10 pr-11 ${className}`}
      />
      <button
        type="button"
        onClick={() => setVisible((v) => !v)}
        aria-label={visible ? t("hidePassword") : t("showPassword")}
        aria-pressed={visible}
        className="absolute right-0.5 top-1/2 flex size-11 -translate-y-1/2 items-center justify-center rounded-lg text-neutral-500 transition hover:bg-slate-50 hover:text-blue-700"
      >
        {visible ? ICONS.eyeOff : ICONS.eye}
      </button>
    </div>
  );
}

/** Kotak pesan error yang konsisten untuk semua form auth. */
export function AuthError({ message }: { message?: string | null }) {
  if (!message) return null;
  return (
    <div
      role="alert"
      className="flex items-start gap-2.5 rounded-lg bg-red-50 px-3.5 py-3 text-sm text-red-800"
    >
      <svg className="mt-0.5 h-4 w-4 shrink-0 text-red-700" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <circle cx="12" cy="12" r="10" />
        <path d="M12 8v4M12 16h.01" />
      </svg>
      <span className="leading-relaxed">{message}</span>
    </div>
  );
}

/** Tombol utama dengan indikator saat memproses. */
export function AuthSubmit({
  pending,
  label,
  pendingLabel,
}: {
  pending: boolean;
  label: string;
  pendingLabel: string;
}) {
  return (
    <button type="submit" disabled={pending} className="inline-flex h-[46px] w-full cursor-pointer items-center justify-center gap-2 rounded-[9px] bg-[#183ad6] text-sm font-semibold text-white transition-colors hover:bg-[#122eaf] disabled:cursor-wait disabled:opacity-60">
      {pending ? (
        <>
          <svg className="h-4 w-4 animate-spin" viewBox="0 0 24 24" fill="none" aria-hidden>
            <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity="0.25" strokeWidth="3" />
            <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
          </svg>
          {pendingLabel}
        </>
      ) : label}
    </button>
  );
}

/** Kotak info kuning (spam notice, 2FA admin, dsb.). */
export function AuthNotice({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex items-start gap-2.5 rounded-lg bg-amber-50 px-3.5 py-3">
      <svg className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <rect x="2" y="4" width="20" height="16" rx="2" />
        <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
      </svg>
      <div className="text-xs leading-relaxed text-amber-950">{children}</div>
    </div>
  );
}

export function StepIndicator({ steps, current }: { steps: string[]; current: number }) {
  return (
    <ol className="mb-6 flex items-center gap-2 text-xs">
      {steps.map((label, i) => {
        const n = i + 1;
        const reached = n <= current;
        return (
          <li key={label} aria-current={n === current ? "step" : undefined}
            className={`flex items-center gap-1.5 whitespace-nowrap not-first:flex-1 ${reached ? "text-[#2045dc]" : "text-[#606574]"}`}>
            {i > 0 && <span className={`h-px flex-1 ${reached ? "bg-blue-600" : "bg-slate-200"}`} />}
            <span className={`grid size-6 place-items-center rounded-full font-semibold ${reached ? "bg-[#2045dc] text-white" : "ring-1 ring-slate-300 ring-inset"}`}>
              {n < current ? "✓" : n}
            </span>
            {label}
          </li>
        );
      })}
    </ol>
  );
}

const svg = {
  width: 16,
  height: 16,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  "aria-hidden": true,
};

const ICONS = {
  mail: (
    <svg {...svg}>
      <rect x="2" y="4" width="20" height="16" rx="2" />
      <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
    </svg>
  ),
  user: (
    <svg {...svg}>
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21a8 8 0 0 1 16 0" />
    </svg>
  ),
  key: (
    <svg {...svg}>
      <path d="m15.5 7.5 2.3 2.3a1 1 0 0 0 1.4 0l2.1-2.1a1 1 0 0 0 0-1.4L19 4" />
      <path d="m21 2-9.6 9.6" />
      <circle cx="7.5" cy="15.5" r="5.5" />
    </svg>
  ),
  lock: (
    <svg {...svg}>
      <rect x="3" y="11" width="18" height="11" rx="2" />
      <path d="M7 11V7a5 5 0 0 1 10 0v4" />
    </svg>
  ),
  eye: (
    <svg {...svg}>
      <path d="M2.06 12.35a1 1 0 0 1 0-.7 10.75 10.75 0 0 1 19.88 0 1 1 0 0 1 0 .7 10.75 10.75 0 0 1-19.88 0" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  ),
  eyeOff: (
    <svg {...svg}>
      <path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c4.97 0 8.5 3.5 9.94 6.65a1 1 0 0 1 0 .7 10.8 10.8 0 0 1-1.44 2.49" />
      <path d="M14.08 14.16a3 3 0 0 1-4.24-4.24" />
      <path d="M17.48 17.5A10.7 10.7 0 0 1 12 19c-4.97 0-8.5-3.5-9.94-6.65a1 1 0 0 1 0-.7 10.8 10.8 0 0 1 4.44-5.15" />
      <path d="m2 2 20 20" />
    </svg>
  ),
};
