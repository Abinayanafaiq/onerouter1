"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";

export function CopyModelId({ modelId, name }: { modelId: string; name: string }) {
  const t = useTranslations("Models");
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => () => clearTimeout(timer.current), []);

  async function copy() {
    try {
      await navigator.clipboard.writeText(modelId);
    } catch {
      return; // Izin clipboard ditolak; model ID tetap bisa disalin manual dari tabel.
    }
    setCopied(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(false), 1800);
  }

  return (
    <button type="button" onClick={copy}
      className="inline-flex min-h-11 min-w-[140px] cursor-pointer items-center justify-center rounded-xl bg-[#e4efff] px-4 text-[15px] font-semibold transition-colors hover:bg-[#cfe0ff]">
      <span aria-live="polite">{copied ? t("copied") : t("copyId")}</span>
      <span className="sr-only"> {name}</span>
    </button>
  );
}
