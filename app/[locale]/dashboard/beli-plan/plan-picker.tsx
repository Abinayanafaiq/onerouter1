"use client";

import { useId, useState, type ReactNode } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { canBuyPlan, selectedPlan, type PlanOption } from "./plan-options";

const rupiah = (price: number) => "Rp" + price.toLocaleString("id-ID");

export function PlanPicker({ options, children }: { options: PlanOption[]; children?: ReactNode }) {
  const t = useTranslations("BuyPlan");
  const locale = useLocale();
  const group = useId();
  const [choice, setChoice] = useState(() => selectedPlan(options).id);
  const selected = selectedPlan(options, choice);
  const canBuy = canBuyPlan(selected);
  const hasStock = options.some(canBuyPlan);

  return (
    <div className="flex min-w-0 flex-col justify-center p-4 @min-[430px]:p-6 @min-[940px]:p-8">
      {children}
      <fieldset className="min-w-0">
        <legend className="text-xl font-semibold tracking-[-0.035em]">{t("chooseCapacity")}</legend>
        <p className="mb-5 mt-1 text-[13px] leading-relaxed text-zinc-400">{t("capacityHint")}</p>
        <div className="space-y-2.5">
          {options.map(option => {
            const checked = option.id === selected.id;
            return (
              <label key={option.id} className={`flex cursor-pointer items-center gap-2 rounded-xl px-3 py-3.5 ring-1 ring-inset transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-[#ffb17d] @min-[420px]:gap-3 @min-[420px]:px-4 ${checked
                ? "ring-[#ffb17d] bg-[#2d231f]"
                : "ring-[#39393f] bg-[#171719] hover:ring-zinc-500"}`}>
                <input type="radio" name={group} value={option.id} checked={checked}
                  onChange={() => setChoice(option.id)} className="sr-only" />
                <span aria-hidden className={`grid size-4 shrink-0 place-items-center rounded-full ring-1 ring-inset ${checked ? "ring-[#ffb17d]" : "ring-zinc-500"}`}>
                  {checked && <span className="size-2 rounded-full bg-[#ffb17d]" />}
                </span>
                <span className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-x-2 gap-y-1">
                  <span className="min-w-0 [overflow-wrap:anywhere]">
                    <span className="block text-sm font-semibold tracking-tight @min-[420px]:text-[15px]">
                      {option.limit ? t("requests", { count: option.limit }) : t("capacity")}
                    </span>
                    <span className="mt-0.5 block text-xs text-zinc-400">
                      {!option.ready ? t("unavailable") : !option.available && hasStock
                        ? t("sold") : option.limit === 1 ? t("single") : t("parallel")}
                    </span>
                    {option.name && <span className="mt-1 block text-xs text-zinc-300">{option.name}</span>}
                  </span>
                  <span className="text-sm font-semibold tracking-[-0.035em] @min-[420px]:text-base">{rupiah(option.price)}</span>
                </span>
              </label>
            );
          })}
        </div>
      </fieldset>
      {selected.description && <p className="mt-3 text-sm text-zinc-300 [overflow-wrap:anywhere]">{selected.description}</p>}
      {/* Di layar sempit, harga dan tombol beli selalu menempel di bawah layar. */}
      <div className="sticky bottom-0 z-10 -mx-4 mt-6 -mb-4 flex flex-wrap items-center justify-between gap-3 border-t-[1px] border-white/10 bg-[#1a1a1e] px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] @min-[430px]:-mx-6 @min-[430px]:-mb-6 @min-[430px]:px-6 @min-[740px]:static @min-[740px]:mx-0 @min-[740px]:mb-0 @min-[740px]:px-0 @min-[740px]:pt-5 @min-[740px]:pb-0">
        <div aria-live="polite" aria-atomic="true">
          <p className="text-[25px] leading-tight font-semibold tracking-[-0.055em] @min-[420px]:text-3xl">{rupiah(selected.price)}</p>
          {!!selected.toksPrice && <p className="mt-1 text-[13px] text-zinc-400">{t("or")} {selected.toksPrice.toLocaleString(locale)} TOKS</p>}
        </div>
        {canBuy ? (
          <div className="text-center">
            <Link href={"/checkout/" + selected.id}
              className="flex min-h-11 items-center justify-center rounded-[10px] bg-[#ffb17d] px-4 text-sm font-semibold text-[#281709] hover:brightness-110 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#ffb17d] @min-[420px]:min-w-36">
              {t("buy")}
            </Link>
            <p className="mt-1.5 text-xs text-zinc-400">{t("stock", { stock: selected.available })}</p>
          </div>
        ) : (
          <button disabled className="min-h-11 rounded-[10px] bg-[#2a2a30] px-4 text-sm font-medium text-zinc-300 @min-[420px]:min-w-36">
            {selected.ready ? t("sold") : t("unavailable")}
          </button>
        )}
      </div>
    </div>
  );
}
