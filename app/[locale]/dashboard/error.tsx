"use client";

import { useEffect } from "react";
import { useTranslations } from "next-intl";

export default function DashboardError({
  error,
  unstable_retry,
}: {
  error: Error & { digest?: string };
  unstable_retry: () => void;
}) {
  const t = useTranslations("Overview");

  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="mx-auto max-w-md py-20 text-center">
      <div className="glass rounded-2xl p-8">
        <h1 className="text-lg font-semibold tracking-tight">{t("errorTitle")}</h1>
        <p className="mt-2 text-sm text-muted-foreground">{t("errorDesc")}</p>
        <button
          type="button"
          onClick={() => unstable_retry()}
          className="btn-accent mt-5 rounded-lg px-4 py-2.5 text-xs"
        >
          {t("errorRetry")}
        </button>
        {error.digest && (
          <div className="mt-4 font-mono text-[10px] text-muted-foreground/70">
            ERROR {error.digest}
          </div>
        )}
      </div>
    </div>
  );
}
