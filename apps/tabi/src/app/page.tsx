"use client";

import { useMemo } from "react";
import { REGIONS, isPref, prefName } from "@note/core/map/japan";
import { useSessionValue } from "@note/core/platform/sessionState";
import { APP_ID } from "@/lib/appConfig";
import { CityMap } from "@/components/CityMap";
import { HeatLegend, JapanMap } from "@/components/JapanMap";
import { PlaceRow } from "@/components/PlaceRow";
import { Screen } from "@/components/Screen";
import { sortByLastVisit, visitedPlaces } from "@/lib/places";
import { cityCounts, prefCounts, totals } from "@/lib/stats";
import { useTabi } from "@/lib/TabiProvider";
import type { Place } from "@/lib/types";

// 行った(最初に開く画面。docs/SPEC.md §5.2): 行った都道府県の地図と、選んだ範囲で絞った一覧。
export default function WentPage() {
  const { places, me } = useTabi();
  // 絞り込みは、場所を開いて戻っても同じ条件で出すため sessionStorage に覚える(#643。#550 と同じ)。
  // 地方の番号(文字列) / "abroad" / null(全国)。既定の全国は覚えない。
  const [scopeValue, setScopeValue] = useSessionValue(
    `${APP_ID}:went:scope`,
    (v): v is string => v === "abroad" || (/^\d+$/.test(v) && Number(v) < REGIONS.length),
  );
  const scope: number | "abroad" | null = scopeValue === null ? null : scopeValue === "abroad" ? "abroad" : Number(scopeValue);
  const setScope = (value: number | "abroad" | null) => setScopeValue(value === null ? null : String(value));
  const [pref, setPref] = useSessionValue(`${APP_ID}:went:pref`, (v): v is string => isPref(v));
  const [city, setCity] = useSessionValue(`${APP_ID}:went:city`, (v): v is string => v.length > 0);
  const visited = useMemo(() => visitedPlaces(places), [places]);
  const counts = useMemo(() => prefCounts(places), [places]);
  const cities = useMemo(() => (pref ? cityCounts(places, pref) : {}), [places, pref]);
  const t = totals(places);

  const inRegion = (p: Place, r: number) => p.country === "JP" && !!p.pref && (REGIONS[r]?.prefs.includes(p.pref) ?? false);
  const regionCount = (r: number) => visited.filter((p) => inRegion(p, r)).length;
  const abroadCount = visited.filter((p) => p.country !== "JP").length;

  const list = sortByLastVisit(
    visited.filter((p) => {
      if (pref) return p.country === "JP" && p.pref === pref && (!city || p.city === city);
      if (scope === null) return true;
      if (scope === "abroad") return p.country !== "JP";
      return inRegion(p, scope);
    }),
  );
  const title = pref ? `${prefName(pref)}${city ? `・${city}` : ""}` : scope === null ? "すべて" : scope === "abroad" ? "海外" : (REGIONS[scope]?.name ?? "");

  const chip = (key: string, label: string, n: number | null, on: boolean, click: () => void) => (
    <button
      key={key}
      type="button"
      onClick={click}
      aria-pressed={on}
      className={`flex min-h-11 flex-none items-center rounded-[10px] border px-3 py-2 text-sm font-bold ${on ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-text)]" : "border-[var(--line)] bg-[var(--surface)] text-[var(--ink)]"}`}
    >
      {label}
      {n !== null && <small className="ml-1 font-normal text-[var(--sub)]">{n}</small>}
    </button>
  );

  return (
    <Screen notice>
      <div role="group" aria-label="地方" className="flex flex-wrap gap-2">
        {chip("all", "全国", visited.length, scope === null && !pref, () => { setScope(null); setPref(null); setCity(null); })}
        {REGIONS.map((r, i) => chip(r.name, r.name, regionCount(i), scope === i && !pref, () => { setScope(scope === i ? null : i); setPref(null); setCity(null); }))}
        {chip("abroad", "海外", abroadCount, scope === "abroad", () => { setScope(scope === "abroad" ? null : "abroad"); setPref(null); setCity(null); })}
      </div>

      {scope !== "abroad" && (
        <section aria-label="行った都道府県の地図" className="flex flex-col gap-2">
          {pref ? (
            <>
              <div className="flex items-center justify-between gap-2">
                {/* 押した県・市区町村の名前と回数は、地図の塗りの濃さだけでなく文字でも出す(#528。読み上げにも伝える)。 */}
                <div aria-live="polite">
                  <p className="text-sm font-bold">
                    {prefName(pref)}・{counts[pref] ?? 0}回<span className="font-normal text-[var(--sub)]">・行った市区町村 {Object.keys(cities).length}</span>
                  </p>
                  {city && (
                    <p className="text-sm font-bold" data-testid="picked-city">
                      {city}・{cities[city] ?? 0}回
                    </p>
                  )}
                </div>
                <button type="button" onClick={() => { setPref(null); setCity(null); }} className="min-h-11 flex-none rounded-[10px] border border-[var(--line)] bg-[var(--surface)] px-3 text-sm font-bold text-[var(--ink)]">
                  ← 全国
                </button>
              </div>
              <CityMap pref={pref} counts={cities} selected={city} onPick={(name) => setCity(city === name ? null : name)} />
              <HeatLegend />
              <p className="text-center text-[12px] text-[var(--sub)]">市区町村をタップすると、その場所だけを下に出します。</p>
            </>
          ) : (
            <>
              <p className="text-sm font-bold">
                {t.prefs} 都道府県・{t.places} か所{t.countries > 0 && <span className="font-normal text-[var(--sub)]">・海外 {t.countries} か国</span>}
              </p>
              <JapanMap counts={counts} region={typeof scope === "number" ? scope : null} selected={pref} onPick={(id) => { setPref(id); setCity(null); }} />
              <HeatLegend />
              <p className="text-center text-[12px] text-[var(--sub)]">県をタップすると、その県の市区町村の地図に変わります。</p>
            </>
          )}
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

