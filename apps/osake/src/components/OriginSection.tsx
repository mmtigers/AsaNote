"use client";

import { useMemo, useState } from "react";
import { CountryChips } from "@/components/CountryChips";
import { DrinkRow } from "@/components/DrinkRow";
import { OriginMap } from "@/components/OriginMap";
import { BottomSheet as Sheet } from "@note/core/platform/components/Dialog";
import { AREAS, JAPAN, countryName, flag, prefName } from "@/lib/origins";
import { PREF_TOTAL, countriesByCount, originCounts, prefCount, type DrinkSummary } from "@/lib/stats";

type Opened = { title: string; items: DrinkSummary[] };

// 飲んだ産地の地図(docs/SPEC.md §5.2)。国を選んで、その国の地図で見る。種類の「日本酒」では日本だけ。
// 地図に出すのは、自分が記録を付けたお酒だけ(items にそれだけを渡す)。
export function OriginSection({ items, onlyJapan, autoCountry }: { items: readonly DrinkSummary[]; onlyJapan: boolean; autoCountry: string | null }) {
  const counts = useMemo(() => originCounts(items.map((s) => s.drink)), [items]);
  const [picked, setPicked] = useState<string | null>(null);
  const [area, setArea] = useState<number | null>(null);
  const [opened, setOpened] = useState<Opened | null>(null);
  const country = onlyJapan ? JAPAN : (picked ?? autoCountry ?? JAPAN);

  const drunk = countriesByCount(counts.countries).map((c) => c.id).filter((id) => id !== JAPAN);
  const chipIds = [JAPAN, ...drunk];
  const regionCounts = counts.regions.get(country) ?? new Map<string, number>();

  const open = (title: string, match: (s: DrinkSummary) => boolean) => {
    const found = items.filter(match);
    if (found.length > 0) setOpened({ title, items: found });
  };

  return (
    <section aria-label="飲んだ産地の地図" className="flex flex-col gap-2">
      <h2 className="text-sm font-bold">飲んだ産地</h2>
      {!onlyJapan && (
        <CountryChips value={country} ids={chipIds} counts={counts.countries} onPick={(id) => { setPicked(id); setArea(null); }} />
      )}

      {country === JAPAN ? (
        <>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="地方">
            <button type="button" aria-pressed={area === null} onClick={() => setArea(null)} className={`rounded-full border px-2.5 py-1 text-xs ${area === null ? "border-[var(--ink)] font-bold" : "border-[var(--line)]"}`}>
              全国 {counts.countries.get(JAPAN) ?? 0}
            </button>
            {AREAS.map((a, i) => (
              <button key={a.name} type="button" aria-pressed={area === i} onClick={() => setArea(i)} className={`rounded-full border px-2.5 py-1 text-xs ${area === i ? "border-[var(--ink)] font-bold" : "border-[var(--line)]"}`}>
                {a.name} {counts.areas.get(i) ?? 0}
              </button>
            ))}
          </div>
          <OriginMap
            country={JAPAN}
            area={area}
            prefCounts={counts.prefs}
            regionCounts={new Map()}
            selectedPref={null}
            selectedRegion={null}
            onPref={(id) => open(prefName(id), (s) => s.drink.origin.country === JAPAN && s.drink.origin.pref === id)}
          />
          <p className="text-xs text-[var(--sub)]">{prefCount(counts)} / {PREF_TOTAL} 都道府県</p>
        </>
      ) : (
        <>
          <OriginMap
            country={country}
            area={null}
            prefCounts={new Map()}
            regionCounts={regionCounts}
            selectedPref={null}
            selectedRegion={null}
            onRegion={(name) => open(`${countryName(country)}・${name}`, (s) => s.drink.origin.country === country && s.drink.origin.region === name)}
          />
          {(counts.countries.get(country) ?? 0) === 0 && (
            <p className="text-sm text-[var(--sub)]">{flag(country)} {countryName(country)}のお酒はまだ飲んでいません。</p>
          )}
        </>
      )}

      {opened && (
        <Sheet title={opened.title} onClose={() => setOpened(null)}>
          <h3 className="mb-2 text-base font-bold">{opened.title}</h3>
          <div>{opened.items.map((s) => <DrinkRow key={s.drink.id} item={s} />)}</div>
          <button type="button" onClick={() => setOpened(null)} className="mt-4 h-[52px] w-full rounded-[12px] border border-[var(--line)] bg-[var(--surface)] text-[15px] font-medium">← もどる</button>
        </Sheet>
      )}
    </section>
  );
}

