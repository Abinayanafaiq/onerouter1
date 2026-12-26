"use client";

import { Fragment, useEffect, useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { CopyButton, Icon } from "@/app/components/model-controls";

/** Data yang harus dipasang pembeli di aplikasinya: Base URL, API key, dan ID model. */
export function PlanSetup({ base, secret, masked, models }: {
  base: string;
  secret: string | null;
  masked: string;
  models: string[];
}) {
  const t = useTranslations("BuyPlan");
  const copy = useTranslations("MyPackages");
  const [visible, setVisible] = useState(false);
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");

  useEffect(() => {
    if (!visible) return;
    const timer = setTimeout(() => setVisible(false), 30_000);
    return () => clearTimeout(timer);
  }, [visible]);
  useEffect(() => {
    if (state === "idle") return;
    const timer = setTimeout(() => setState("idle"), 1800);
    return () => clearTimeout(timer);
  }, [state]);

  async function copyAll() {
    try {
      await navigator.clipboard.writeText([`Base URL: ${base}`, `API key: ${secret}`, `Model: ${models.join(", ")}`].join("\n"));
      setState("copied");
    } catch {
      setState("failed");
    }
  }

  const reveal = copy(visible ? "revealHide" : "revealShow");
  return (
    <div className="flex min-w-0 flex-col justify-center bg-[#1c1c20] p-5 @min-[760px]:p-8">
      <h4 className="text-[17px] leading-snug font-semibold tracking-tight">{t("setupTitle")}</h4>
      <p className="mt-1 text-sm leading-relaxed text-zinc-400">{t("setupHint")}</p>
      <dl className="mt-4 rounded-[14px] bg-[#111113]">
        <Row label="Base URL" value={base}><CopyButton value={base} label={copy("copyUrl")} /></Row>
        <Row label="API key" value={visible && secret ? secret : masked}>
          {secret && (
            <>
              <button type="button" title={reveal} aria-label={reveal} aria-pressed={visible} onClick={() => setVisible(!visible)}
                className="grid size-8 shrink-0 cursor-pointer place-items-center rounded-md text-zinc-400 hover:bg-white/10 hover:text-white">
                <svg className="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden>
                  <path d={visible ? "M3 3l18 18M5 7q-2 2-3 5 6 10 14 6M9 5q8-2 13 7l-2 3" : "M2 12q10-16 20 0-10 16-20 0 M15 12a3 3 0 11-6 0 3 3 0 016 0"} />
                </svg>
              </button>
              <CopyButton value={secret} label={copy("copyKey")} />
            </>
          )}
        </Row>
        {models.map((model) => <Row key={model} label="Model" value={model}><CopyButton value={model} label={copy("copyModel")} /></Row>)}
      </dl>
      {secret && (
        <button type="button" onClick={copyAll}
          className="mt-3.5 flex min-h-[46px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#ffb380] px-4 text-[15px] font-semibold text-[#251509] transition-colors hover:bg-[#ffc49b]">
          <Icon name={state === "copied" ? "check" : "copy"} className="size-[18px]" />
          <span aria-live="polite">
            {state === "copied" ? t("setupCopied") : state === "failed" ? t("setupFailed") : t(models.length === 1 ? "setupCopyThree" : "setupCopyAll")}
          </span>
        </button>
      )}
    </div>
  );
}

function Row({ label, value, children }: { label: string; value: string; children: ReactNode }) {
  return (
    <div className="flex items-center gap-1 px-4 py-3 not-first:border-t not-first:border-white/[0.09] @min-[420px]:pl-[18px]">
      <div className="min-w-0 flex-1">
        <dt className="text-[13px] leading-snug text-zinc-400">{label}</dt>
        <dd className="mt-0.5 font-mono text-[12.5px] leading-normal tracking-[-0.04em] [overflow-wrap:anywhere] @min-[420px]:text-sm @min-[420px]:tracking-normal">
          {/* Alamat panjang patah setelah garis miring, bukan di tengah kata. */}
          {value.split("/").map((part, i) => <Fragment key={i}>{i > 0 && <>/<wbr /></>}{part}</Fragment>)}
        </dd>
      </div>
      {children}
    </div>
  );
}
