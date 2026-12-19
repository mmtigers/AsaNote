"use client";

import { AREAS, JAPAN, PREF_IDS, prefName } from "@/lib/origins";
import { JAPAN_MAP, countryMap, japanViewBox, regionPoints } from "@/lib/maps";

// 産地の地図(docs/SPEC.md §4.1・§5.2)。日本は都道府県の形、そのほかの国は国の形と産地の点。
// 飲んだ産地は、本数が多いほど濃く塗る(日本)/ 大きな点に名前と本数を出す(国)。タップで選ぶ。
export function OriginMap({
  country,
  area,
  prefCounts,
  regionCounts,
  selectedPref,
  selectedRegion,
  onPref,
  onRegion,
}: {
  country: string;
  area: number | null;
  prefCounts: ReadonlyMap<string, number>;
  regionCounts: ReadonlyMap<string, number>;
  selectedPref: string | null;
  selectedRegion: string | null;
  onPref?: (id: string) => void;
  onRegion?: (name: string) => void;
}) {
  if (country === JAPAN) {
    const max = Math.max(1, ...prefCounts.values());
    const shown = area === null ? PREF_IDS : (AREAS[area]?.prefs ?? PREF_IDS);
    return (
      <svg viewBox={japanViewBox(area)} role="group" aria-label="日本地図" className="w-full">
        {PREF_IDS.map((id) => {
          const count = prefCounts.get(id) ?? 0;
          const entry = JAPAN_MAP.prefs[id];
          if (!entry) return null;
          const on = id === selectedPref;
          // 地方を選んでいるときは、その地方の県だけをキーボードで移る(#602)。
          const inArea = area === null || shown.includes(id);
          return (
            <path
              key={id}
              d={entry.d}
              role="button"
              tabIndex={inArea ? 0 : -1}
              aria-label={`${prefName(id)}${count ? ` ${count}本` : ""}`}
              aria-pressed={on}
              onClick={() => onPref?.(id)}
              onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && onPref?.(id)}
              fill={count ? `color-mix(in srgb, var(--accent) ${25 + Math.round((count / max) * 65)}%, var(--surface))` : "var(--surface)"}
              stroke={on ? "var(--ink)" : "var(--line)"}
              strokeWidth={on ? 2 : 0.8}
              style={{ cursor: onPref ? "pointer" : "default" }}
            />
          );
        })}
        {area !== null &&
          shown.map((id) => {
            const bb = JAPAN_MAP.prefs[id]?.bb;
            if (!bb) return null;
            return (
              <text key={id} x={(bb[0] + bb[2]) / 2} y={(bb[1] + bb[3]) / 2} textAnchor="middle" fontSize={9} fill="var(--ink)" pointerEvents="none">
                {prefName(id)}
              </text>
            );
          })}
      </svg>
    );
  }

  const map = countryMap(country);
  if (!map) return null;
  const points = regionPoints(country);
  return (
    <svg viewBox={`0 0 ${map.w} ${map.h}`} role="group" aria-label="国の地図" className="mx-auto w-full max-w-sm">
      <path d={map.d} fill="var(--surface)" stroke="var(--line)" strokeWidth={1} />
      {points.map((p) => {
        const count = regionCounts.get(p.name) ?? 0;
        const on = p.name === selectedRegion;
        return (
          <g
            key={p.name}
            role="button"
            tabIndex={0}
            aria-label={`${p.name}${count ? ` ${count}本` : ""}`}
            aria-pressed={on}
            onClick={() => onRegion?.(p.name)}
            onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && onRegion?.(p.name)}
            style={{ cursor: onRegion ? "pointer" : "default" }}
          >
            <circle cx={p.x} cy={p.y} r={16} fill="transparent" />
            <circle cx={p.x} cy={p.y} r={count || on ? 8 : 4.5} fill={count || on ? "var(--accent)" : "var(--sub)"} opacity={count || on ? 1 : 0.35} stroke={on ? "var(--ink)" : "none"} strokeWidth={2} />
            {(count > 0 || on) && (
              <text x={p.x + 11} y={p.y + 4} fontSize={12} fill="var(--ink)" pointerEvents="none">
                {p.name}
                {count ? ` ${count}` : ""}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}
