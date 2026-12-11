"use client";

import { BODY, AXIS, LIKED, type Kind } from "@/lib/kinds";
import { dotOffset, type Preference, type TastePoint } from "@/lib/taste";

// 好みの地図(SPEC §5・§6)。ヨコ = 種類ごとの味、タテ = 飲みごたえ。SVG を自前で描く。
const px = (v: number) => 30 + v * 2.6;
const py = (v: number) => 290 - v * 2.6;

export function TasteMap({
  kind,
  points,
  pref,
  onSelect,
}: {
  kind: Kind;
  points: readonly TastePoint[];
  pref: Preference | null;
  onSelect: (point: TastePoint) => void;
}) {
  const [left, right] = AXIS[kind].ends;
  const [low, high] = BODY.ends;
  return (
    <svg viewBox="0 0 320 320" role="img" aria-label="好みの地図" className="w-full">
      <rect x="30" y="30" width="260" height="260" rx="12" fill="var(--map)" stroke="var(--line)" />
      <line x1="160" y1="34" x2="160" y2="286" stroke="var(--line)" strokeDasharray="4 5" />
      <line x1="34" y1="160" x2="286" y2="160" stroke="var(--line)" strokeDasharray="4 5" />
      {pref && (
        <circle cx={px(pref.x)} cy={py(pref.y)} r="48" fill="var(--glow)" fillOpacity=".1" stroke="var(--glow)" strokeWidth="1.2" strokeDasharray="3 4" />
      )}
      {points.map((p) => {
        const { dx, dy } = dotOffset(p.drink.id);
        const liked = p.tasting.rating === LIKED;
        const middle = p.tasting.rating === 2;
        return (
          <circle
            key={p.drink.id}
            data-testid="taste-dot"
            cx={px(p.x) + dx}
            cy={py(p.y) + dy}
            r="9"
            fill={liked ? "var(--accent)" : middle ? "var(--amber)" : "none"}
            fillOpacity={middle ? 0.75 : 1}
            stroke={liked || middle ? "var(--map)" : "var(--sub)"}
            strokeWidth="2"
            className="cursor-pointer"
            onClick={() => onSelect(p)}
          >
            <title>{p.drink.name}</title>
          </circle>
        );
      })}
      <text x="30" y="308" fontSize="11" fill="var(--sub)">{left}</text>
      <text x="290" y="308" fontSize="11" fill="var(--sub)" textAnchor="end">{right}</text>
      <text x="26" y="290" fontSize="11" fill="var(--sub)" textAnchor="end">{low}</text>
      <text x="26" y="40" fontSize="11" fill="var(--sub)" textAnchor="end">{high}</text>
    </svg>
  );
}
