"use client";

import { useMemo, useState } from "react";
import { REGIONS, prefName } from "@note/core/map/japan";
import { HeatLegend, JapanMap } from "@/components/JapanMap";
import { PlaceRow } from "@/components/PlaceRow";
import { Screen } from "@/components/Screen";
import { sortByLastVisit, visitedPlaces } from "@/lib/places";
import { prefCounts, totals } from "@/lib/stats";
import { useTabi } from "@/lib/TabiProvider";
import type { Place } from "@/lib/types";

// 行った(最初に開く画面。docs/SPEC.md §5.2): 行った都道府県の地図と、選んだ範囲で絞った一覧。
export default function WentPage() {
  const { places, me } = useTabi();
  // 地方の番号 / "abroad" / null(全国)
  const [scope, setScope] = useState<number | "abroad" | null>(null);
  const [pref, setPref] = useState<string | null>(null);
  const visited = useMemo(() => visitedPlaces(places), [places]);
  const counts = useMemo(() => prefCounts(places), [places]);
  const t = totals(places);

  const inRegion = (p: Place, r: number) => p.country === "JP" && !!p.pref && (REGIONS[r]?.prefs.includes(p.pref) ?? false);
  const regionCount = (r: number) => visited.filter((p) => inRegion(p, r)).length;
  const abroadCount = visited.filter((p) => p.country !== "JP").length;

  const list = sortByLastVisit(
    visited.filter((p) => {
      if (pref) return p.country === "JP" && p.pref === pref;
      if (scope === null) return true;
      if (scope === "abroad") return p.country !== "JP";
      return inRegion(p, scope);
    }),
  );
  const title = pref ? prefName(pref) : scope === null ? "すべて" : scope === "abroad" ? "海外" : (REGIONS[scope]?.name ?? "");

  const chip = (key: string, label: string, n: number | null, on: boolean, click: () => void) => (
    <button
      key={key}
      type="button"
      onClick={click}
      aria-pressed={on}
      className={`flex-none rounded-[10px] border px-3 py-2 text-sm font-bold ${on ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]" : "border-[var(--line)] bg-[var(--surface)] text-[var(--ink)]"}`}
    >
      {label}
      {n !== null && <small className="ml-1 font-normal text-[var(--sub)]">{n}</small>}
    </button>
  );

  return (
    <Screen notice>
      <div role="group" aria-label="地方" className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
        {chip("all", "全国", visited.length, scope === null && !pref, () => { setScope(null); setPref(null); })}
        {REGIONS.map((r, i) => chip(r.name, r.name, regionCount(i), scope === i && !pref, () => { setScope(scope === i ? null : i); setPref(null); }))}
        {chip("abroad", "海外", abroadCount, scope === "abroad", () => { setScope(scope === "abroad" ? null : "abroad"); setPref(null); })}
      </div>

      {scope !== "abroad" && (
        <section aria-label="行った都道府県の地図" className="flex flex-col gap-2">
          <p className="text-sm font-bold">
            {t.prefs} 都道府県・{t.places} か所{t.countries > 0 && <span className="font-normal text-[var(--sub)]">・海外 {t.countries} か国</span>}
          </p>
          <JapanMap counts={counts} region={typeof scope === "number" ? scope : null} selected={pref} onPick={(id) => { setPref(pref === id ? null : id); }} />
          <HeatLegend />
          <p className="text-center text-[12px] text-[var(--sub)]">県をタップすると、その県の場所だけを下に出します。</p>
        </section>
      )}

      <section aria-label={`${title}の場所`}>
        <h2 className="hand mb-1 text-[21px]">
          {title}の場所 <span className="text-[14px] text-[var(--sub)]">{list.length}か所</span>
        </h2>
        {list.length === 0 ? (
          <p className="py-6 text-center text-sm text-[var(--sub)]">
            {visited.length === 0 ? "まだ場所がありません。真ん中の「記録」から、行った場所を残してみましょう。" : "この範囲には、まだ場所がありません。"}
          </p>
        ) : (
          <div>{list.map((p) => <PlaceRow key={p.id} place={p} me={me} />)}</div>
        )}
      </section>
    </Screen>
  );
}

