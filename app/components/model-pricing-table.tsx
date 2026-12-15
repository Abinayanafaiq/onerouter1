import { getEnabledModels } from "@/app/lib/models";
import { getLocale, getTranslations } from "next-intl/server";

const TOKS_TO_RP = 1000;
const TOKS_TO_USD = 0.0553;

function fmtRupiah(n: number, locale: string): string {
  return "Rp" + n.toLocaleString(locale, { maximumFractionDigits: 4 });
}

function fmtUsd(rp: number): string {
  const toks = rp / TOKS_TO_RP;
  return "US$" + (toks * TOKS_TO_USD).toFixed(2);
}

function fmtToks(rp: number, locale: string): string {
  return (rp / TOKS_TO_RP).toLocaleString(locale, { maximumFractionDigits: 4 }) + " TOKS";
}

/**
 * DB-driven Model Pricing table. Reads enabled models (and their admin-managed
 * prices) directly from the database so the landing page always reflects the
 * latest values. No hardcoded prices.
 *
 * Models in maintenance mode are shown with a "Maintenance" status badge so
 * users know they are temporarily unavailable.
 */
export async function ModelPricingTable({ compact = false }: { compact?: boolean }) {
  const models = await getEnabledModels();
  const t = await getTranslations("PricingShared");
  const tc = await getTranslations("Common");
  const locale = await getLocale();

  if (models.length === 0) {
    return (
      <div className="border border-foreground/10 rounded-2xl p-8 text-center text-muted-foreground bg-muted/30">
        {t("noModels")}
      </div>
    );
  }

  return (
    <div className="border border-foreground/10 rounded-2xl overflow-hidden bg-muted/30 backdrop-blur">
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-foreground/10 text-left">
              <th className="px-4 py-3 font-semibold text-xs uppercase tracking-wider text-muted-foreground">{t("modelColumn")}</th>
              <th className="px-4 py-3 font-semibold text-xs uppercase tracking-wider text-muted-foreground">{t("providerColumn")}</th>
              <th className="px-4 py-3 font-semibold text-xs uppercase tracking-wider text-muted-foreground">{t("contextColumn")}</th>
              {!compact && (
                <th className="px-4 py-3 font-semibold text-xs uppercase tracking-wider text-muted-foreground">{t("supportColumn")}</th>
              )}
              <th className="px-4 py-3 font-semibold text-xs uppercase tracking-wider text-muted-foreground text-right">{t("inputColumn")}</th>
              <th className="px-4 py-3 font-semibold text-xs uppercase tracking-wider text-muted-foreground text-right">{t("cachedInputColumn")}</th>
              <th className="px-4 py-3 font-semibold text-xs uppercase tracking-wider text-muted-foreground text-right">{t("outputColumn")}</th>
              <th className="px-4 py-3 font-semibold text-xs uppercase tracking-wider text-muted-foreground text-center">{t("statusColumn")}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-foreground/5">
            {models.map((m) => {
              const caps: string[] = [];
              if (m.supportsText) caps.push(t("capText"));
              if (m.supportsImages) caps.push(t("capImages"));
              if (m.supportsStreaming) caps.push(t("capStream"));
              const inRp = Number(m.inputPricePerMillion);
              const cachedRp = Number(m.cachedInputPricePerMillion ?? m.inputPricePerMillion);
              const outRp = Number(m.outputPricePerMillion);
              return (
                <tr key={m.id} className="hover:bg-foreground/[0.03] transition">
                  <td className="px-4 py-3.5">
                    <div className="font-semibold">{m.name}</div>
                    <code className="text-[11px] text-muted-foreground font-mono">{m.modelId}</code>
                  </td>
                  <td className="px-4 py-3.5 text-muted-foreground capitalize">{m.provider}</td>
                  <td className="px-4 py-3.5">
                    <span className="text-xs tabular-nums px-2 py-0.5 rounded-full border border-foreground/15 text-muted-foreground">
                      {m.contextWindow || "—"}
                    </span>
                  </td>
                  {!compact && (
                    <td className="px-4 py-3.5">
                      <div className="flex flex-wrap gap-1">
                        {caps.length === 0 ? (
                          <span className="text-xs px-2 py-0.5 rounded-full bg-foreground/5 text-muted-foreground">
                            —
                          </span>
                        ) : (
                          caps.map((c) => (
                            <span
                              key={c}
                              className="text-xs px-2 py-0.5 rounded-full bg-foreground/5 text-muted-foreground"
                            >
                              {c}
                            </span>
                          ))
                        )}
                      </div>
                    </td>
                  )}
                  <td className="px-4 py-3.5 text-right">
                    <div className="font-semibold tabular-nums">{fmtRupiah(inRp, locale)}</div>
                    <div className="text-[10px] text-muted-foreground tabular-nums">{fmtToks(inRp, locale)} · {fmtUsd(inRp)}</div>
                  </td>
                  <td className="px-4 py-3.5 text-right">
                    <div className="font-semibold tabular-nums">{fmtRupiah(cachedRp, locale)}</div>
                    <div className="text-[10px] text-muted-foreground tabular-nums">{fmtToks(cachedRp, locale)} · {fmtUsd(cachedRp)}</div>
                  </td>
                  <td className="px-4 py-3.5 text-right">
                    <div className="font-semibold tabular-nums">{fmtRupiah(outRp, locale)}</div>
                    <div className="text-[10px] text-muted-foreground tabular-nums">{fmtToks(outRp, locale)} · {fmtUsd(outRp)}</div>
                  </td>
                  <td className="px-4 py-3.5 text-center">
                    {m.maintenanceMode ? (
                      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-yellow-500">
                        <span className="w-1.5 h-1.5 rounded-full bg-yellow-500" />
                        {tc("maintenance")}
                      </span>
                    ) : m.enabled ? (
                      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-green-500">
                        <span className="w-1.5 h-1.5 rounded-full bg-green-500 animate-pulse" />
                        {tc("active")}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-neutral-400">
                        <span className="w-1.5 h-1.5 rounded-full bg-neutral-400" />
                        {t("inactive")}
                      </span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="px-4 py-3 border-t border-foreground/10 text-[11px] text-muted-foreground">
        {t.rich("tableFootnote", {
          b: (chunks) => <strong className="text-foreground">{chunks}</strong>,
        })}
      </div>
    </div>
  );
}
