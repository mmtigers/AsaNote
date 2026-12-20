"use client";

import { useState } from "react";
import { COUNTRIES, MAIN_COUNTRY_IDS, countryName, flag } from "@/lib/origins";

// 国を選ぶボタン(国旗と国名。プルダウンは使わない)。代表的な国と、指定の国(飲んだ国など)を並べ、
// 「＋ ほかの国」で残りの国を開く。
export function CountryChips({
  value,
  ids,
  counts,
  onPick,
}: {
  value: string | null;
  /** 先に並べる国(省略すると代表的な国) */
  ids?: readonly string[];
  counts?: ReadonlyMap<string, number>;
  onPick: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const first = ids ?? MAIN_COUNTRY_IDS;
  const rest = COUNTRIES.filter((c) => !first.includes(c.id));
  const chip = (id: string) => {
    const on = id === value;
    const n = counts?.get(id);
    return (
      <button
        key={id}
        type="button"
        aria-pressed={on}
        onClick={() => onPick(id)}
        className={`inline-flex min-h-11 items-center rounded-full border px-3 py-1.5 text-[13px] ${on ? "border-[var(--accent-strong)] bg-[var(--accent-strong)] text-[var(--accent-ink)]" : "border-[var(--line)] bg-[var(--surface)]"}`}
      >
        {flag(id)} {countryName(id)}
        {n ? ` ${n}` : ""}
      </button>
    );
  };
  return (
    <div className="flex flex-wrap gap-2">
      {first.map(chip)}
      {rest.length > 0 && (
        <button type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)} className="inline-flex min-h-11 items-center rounded-full border border-dashed border-[var(--line)] px-3 py-1.5 text-[13px] text-[var(--sub)]">
          ＋ ほかの国
        </button>
      )}
      {open && rest.map((c) => chip(c.id))}
    </div>
  );
}
