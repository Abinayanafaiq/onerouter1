"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";

const icons = {
  context: <path d="M3 7h18M3 12h18M3 17h11" />,
  play: <path d="M6 4.8a1 1 0 0 1 1.52-.85l12 7.2a1 1 0 0 1 0 1.7l-12 7.2A1 1 0 0 1 6 19.2Z" />,
  info: <><circle cx="12" cy="12" r="9.3" /><path d="M12 11v5m0-9v.5" /></>,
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

export function Icon({ name, className = "size-4" }: { name: keyof typeof icons; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden className={className}>
      {icons[name]}
    </svg>
  );
}

export function CopyButton({ value, label }: { value: string; label: string }) {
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

export const currencies = ["IDR", "TOKS", "USD"] as const;
export const rates = [
  ["cardInput", "inputPricePerMillion"],
  ["cardCachedInput", "cachedInputPricePerMillion"],
  ["cardOutput", "outputPricePerMillion"],
] as const;
