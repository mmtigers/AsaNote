"use client";

import { JAPAN_MAP, PREF_IDS, REGIONS, okinawaInset, prefName } from "@note/core/map/japan";
import { useMapKeyboard } from "@/components/useMapKeyboard";
import { mapBox } from "@/lib/mapBox";
import { heatLevel } from "@/lib/stats";

const HEAT = ["var(--land)", "var(--h1)", "var(--h2)", "var(--h3)", "var(--h4)"] as const;

export type MapMode = "heat" | "want" | "plain";

/**
 * 日本地図(docs/SPEC.md §5.2)。県ごとに、回数の濃さ(heat)・行きたいの旗(want)・同じ色(plain)で塗る。
 * region に地方の番号を渡すと、その地方がちょうど収まる範囲にする(null は全国)。県をタップすると onPick を呼ぶ。
 * onPick があるときは、県が「県名・回数」の名前付きのボタンになり、キーボードでも選べる(#614。Tab で地図に入り、矢印キーで
 * その地方の中の県を移り、Enter・Space で選ぶ)。
 */
export function JapanMap({
  counts = {},
  wanted = [],
  region = null,
  mode = "heat",
  selected = null,
  onPick,
}: {
  counts?: Record<string, number>;
  wanted?: readonly string[];
  region?: number | null;
  mode?: MapMode;
  selected?: string | null;
  onPick?: (pref: string) => void;
}) {
  const [x, y, w, h] = mapBox(region);
  const oki = okinawaInset();
  const keyboard = useMapKeyboard(region === null ? PREF_IDS : (REGIONS[region]?.prefs ?? PREF_IDS), selected, onPick);
  const fillOf = (id: string): string => {
    if (mode === "want") return wanted.includes(id) ? "var(--want)" : "var(--land)";
    if (mode === "plain") return "var(--land)";
    return HEAT[heatLevel(counts[id] ?? 0)];
  };
  return (
    <svg viewBox={`${x} ${y} ${w} ${h}`} className="map-svg w-full rounded-2xl" style={{ background: "var(--sea)", aspectRatio: `${w} / ${h}`, maxHeight: 420 }} role="group" aria-label="日本地図">
      {Object.entries(JAPAN_MAP.prefs).map(([id, p]) => {
        const label =
          mode === "heat" && onPick
            ? `${prefName(id)}・${counts[id] ?? 0}回`
            : `${prefName(id)}${counts[id] ? `・${counts[id]}回` : ""}${mode === "want" && wanted.includes(id) ? "・行きたい" : ""}`;
        const el = (
          <path
            key={id}
            d={p.d}
            fill={fillOf(id)}
            stroke={selected === id ? "var(--accent)" : "var(--surface)"}
            strokeWidth={selected === id ? 1.6 : 0.5}
            vectorEffect="non-scaling-stroke"
            {...keyboard.itemProps(id, label)}
          >
            <title>{label}</title>
          </path>
        );
        return id === "47" ? (
          <g key={id} transform={oki.transform}>
            {el}
          </g>
        ) : (
          el
        );
      })}
      <polyline points={oki.frame} fill="none" stroke="var(--surface)" strokeWidth="1.2" vectorEffect="non-scaling-stroke" />
      {mode === "want" &&
        wanted.map((id) => {
          const p = JAPAN_MAP.prefs[id];
          if (!p) return null;
          const cx = (p.bb[0] + p.bb[2]) / 2;
          const cy = (p.bb[1] + p.bb[3]) / 2;
          const pos = id === "47" ? { x: oki.box[0] + (oki.box[2] - oki.box[0]) / 2, y: oki.box[1] + (oki.box[3] - oki.box[1]) / 2 } : { x: cx, y: cy };
          return (
            <text key={id} x={pos.x} y={pos.y} fontSize="9" textAnchor="middle" aria-hidden="true" pointerEvents="none">
              🚩
            </text>
          );
        })}
    </svg>
  );
}

export function HeatLegend() {
  const items = ["1回", "2〜3回", "4〜6回", "7回〜"];
  return (
    <ul className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[12px] text-[var(--sub)]">
      {items.map((t, i) => (
        <li key={t} className="flex items-center gap-1">
          <span aria-hidden="true" className="inline-block h-3 w-3 rounded-[3px]" style={{ background: HEAT[i + 1] }} />
          {t}
        </li>
      ))}
    </ul>
  );
}
