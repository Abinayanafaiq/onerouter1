"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { CopyButton } from "@/app/components/model-controls";

const icons = {
  packages: "M12 2 3 7v10l9 5 9-5V7L12 2 M3 7l9 5 9-5 M12 12v10",
  models: "M12 3 2 8l10 5 10-5-10-5zM2 12l10 5 10-5M2 16l10 5 10-5",
  history: "M3 10a9 9 0 119 11q-5 0-8-5M3 5v5h5M12 7v5l3 2",
};

export function PackageTabs({ packages, models, history, count }: {
  packages: ReactNode;
  models: ReactNode;
  history: ReactNode;
  count: number;
}) {
  const t = useTranslations("MyPackages");
  const [current, setCurrent] = useState<keyof typeof icons>("packages");
  const tabs = { packages, models, history };
  return (
    <div>
      <div className="mb-5 flex gap-4 border-b-[1px] border-white/10 sm:gap-7" role="group" aria-label={t("title")}>
        {(["packages", "models", "history"] as const).map((tab) => (
          <button
            type="button" key={tab} aria-pressed={current === tab}
            onClick={() => setCurrent(tab)}
            className={`-mb-px flex cursor-pointer items-center gap-2 border-b-2 py-3 text-[13px] font-medium sm:text-sm ${current === tab
              ? "border-[#ffb380] text-white" : "border-transparent text-zinc-400 hover:text-white"}`}
          >
            <svg className="hidden size-4 sm:block" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" aria-hidden>
              <path d={icons[tab]} />
            </svg>
            {t(tab)}
            {tab === "packages" && <span className="hidden rounded bg-white/10 px-1.5 text-xs text-zinc-300 sm:block">{count}</span>}
          </button>
        ))}
      </div>
      {tabs[current]}
    </div>
  );
}

export function ManagePackage({ name, children }: { name: string; children: ReactNode }) {
  const t = useTranslations("MyPackages");
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  return (
    <>
      <button
        type="button" aria-haspopup="dialog" aria-label={`${t("manage")} — ${name}`}
        onClick={() => dialog.current?.showModal()}
        className="ml-auto min-h-10 cursor-pointer rounded-[9px] border-[1px] border-current/35 px-3 text-xs font-semibold text-[color:var(--package-color)] hover:bg-white/5 sm:text-[13px]"
      >
        {t("manage")}
      </button>
      <dialog
        ref={dialog} aria-labelledby={titleId}
        className="fixed inset-0 m-auto max-h-[90dvh] w-[min(460px,92vw)] overflow-y-auto rounded-[18px] border-[1px] border-zinc-700 bg-[#19191c] p-5 text-left text-zinc-100 shadow-2xl backdrop:bg-black/70 backdrop:backdrop-blur-sm sm:p-6"
      >
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 id={titleId} className="text-xl font-semibold tracking-tight">{t("manage")}</h2>
          <button type="button" aria-label={t("close")} onClick={() => dialog.current?.close()}
            className="grid size-9 cursor-pointer place-items-center rounded-lg text-zinc-300 hover:bg-white/10">
            <svg className="size-5" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.6" aria-hidden>
              <path d="m6 6 12 12M18 6 6 18" />
            </svg>
          </button>
        </div>
        {children}
      </dialog>
    </>
  );
}

export function PackageKey({ secret, masked }: { secret: string; masked: string }) {
  const t = useTranslations("MyPackages");
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (!visible) return;
    const timer = setTimeout(() => setVisible(false), 30_000);
    return () => clearTimeout(timer);
  }, [visible]);

  const label = t(visible ? "revealHide" : "revealShow");
  return (
    <div className="flex min-w-0 items-center gap-0.5 text-zinc-300">
      <svg className="mr-1 hidden size-4 shrink-0 text-zinc-400 @min-[345px]:block" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden>
        <path d="M14 14a6 6 0 10-4-4L2 18v4h4v-3h3v-3h3zM16 8h.1" />
      </svg>
      <code className="mr-1 text-xs break-all">{visible ? secret : masked}</code>
      <button type="button" title={label} aria-label={label} aria-pressed={visible} onClick={() => setVisible(!visible)}
        className="grid size-8 shrink-0 cursor-pointer place-items-center rounded-md text-zinc-400 hover:bg-white/10 hover:text-white">
        <svg className="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden>
          <path d={visible ? "M3 3l18 18M5 7q-2 2-3 5 6 10 14 6M9 5q8-2 13 7l-2 3" : "M2 12q10-16 20 0-10 16-20 0 M15 12a3 3 0 11-6 0 3 3 0 016 0"} />
        </svg>
      </button>
      <CopyButton value={secret} label={t("copyKey")} />
    </div>
  );
}
