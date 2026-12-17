"use client";

import { useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { PackageBrandIcon } from "@/app/components/package-brand-icon";

type Group = { key: string; title: string; content: ReactNode };

export default function PackagePicker({ groups }: { groups: Group[] }) {
  const t = useTranslations("BuyPackage");
  const [selection, setSelected] = useState(groups[0]?.key);
  const current = groups.find((group) => group.key === selection) ?? groups[0];
  if (groups.length < 2) return current?.content ?? null;

  return (
    <div>
      <div className="mb-6 flex flex-wrap gap-2" aria-label={t("chooseCategory")} role="group">
        {groups.map((group) => (
          <button
            key={group.key}
            type="button"
            aria-pressed={current.key === group.key}
            onClick={() => setSelected(group.key)}
            className={`inline-flex items-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#ffb380] ${
              current.key === group.key
                ? "border-[#ffb380]/50 bg-[#ffb380]/10 text-[#ffb380]"
                : "border-white/10 bg-white/[0.03] text-zinc-400 hover:border-white/25 hover:text-foreground"
            }`}
          >
            <PackageBrandIcon group={group.key} />
            {group.title}
          </button>
        ))}
      </div>
      {current.content}
    </div>
  );
}
