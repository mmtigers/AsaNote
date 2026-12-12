"use client";

import { useEffect, useState } from "react";
import { type CityMapData, loadCityMap, matchCounts } from "@/lib/cityMap";
import { heatLevel } from "@/lib/stats";

const HEAT = ["var(--land)", "var(--h1)", "var(--h2)", "var(--h3)", "var(--h4)"] as const;

/**
 * 市区町村の地図(docs/SPEC.md §5.2 / §9.5)。行った回数を、全国の地図と同じ4段階で塗る。
 * counts は市区町村の名前ごとの回数。市区町村をタップすると onPick(名前)を呼ぶ。
 */
export function CityMap({
  pref,
  counts,
  selected = null,
  onPick,
}: {
  pref: string;
  counts: Record<string, number>;
  selected?: string | null;
  onPick?: (name: string) => void;
}) {
  const [loaded, setLoaded] = useState<{ pref: string; data: CityMapData | null } | null>(null);
  useEffect(() => {
    let alive = true;
    void loadCityMap(pref).then((data) => {
      if (alive) setLoaded({ pref, data });
    });
    return () => {
      alive = false;
    };
  }, [pref]);

  if (!loaded || loaded.pref !== pref) {
    return <div className="rounded-2xl py-16 text-center text-sm text-[var(--sub)]" style={{ background: "var(--sea)" }}>読み込み中…</div>;
  }
  const data = loaded.data;
  if (!data) return <p className="rounded-2xl py-8 text-center text-sm text-[var(--sub)]" style={{ background: "var(--sea)" }}>この県の地図を読み込めませんでした。</p>;

  const { byCode, unmatched } = matchCounts(data, counts);
  return (
    <div className="flex flex-col gap-1">
      <svg viewBox={`0 0 ${data.w} ${data.h}`} className="map-svg w-full rounded-2xl" style={{ background: "var(--sea)", aspectRatio: `${data.w} / ${data.h}`, maxHeight: 420 }} role="group" aria-label="市区町村の地図">
        {data.cities.map((c) => {
          if (!c.d) return null;
          const n = byCode[c.c] ?? 0;
          const on = selected === c.n;
          return (
            <path
              key={c.c}
              d={c.d}
              fill={HEAT[heatLevel(n)]}
              fillRule="evenodd"
              stroke={on ? "var(--accent)" : "var(--surface)"}
              strokeWidth={on ? 1.6 : 0.5}
              vectorEffect="non-scaling-stroke"
              {...(onPick ? { onClick: () => onPick(c.n), style: { cursor: "pointer" } } : {})}
            >
              <title>{`${c.n}${n ? `・${n}回` : ""}`}</title>
            </path>
          );
        })}
        {data.cities.map((c) => {
          if (!c.p || !byCode[c.c]) return null;
          return (
            <text key={`t${c.c}`} x={c.p[0]} y={c.p[1]} fontSize={Math.max(data.w, data.h) / 38} textAnchor="middle" fill="var(--ink)" stroke="var(--surface)" strokeWidth="0.4" paintOrder="stroke" pointerEvents="none" aria-hidden="true">
              {c.n}
            </text>
          );
        })}
      </svg>
      {unmatched.length > 0 && <p className="text-[12px] text-[var(--sub)]">地図にない市区町村: {unmatched.join("、")}</p>}
      <p className="text-center text-[11px] text-[var(--sub)]">国土交通省 国土数値情報(行政区域データ)をもとに作成</p>
    </div>
  );
}
