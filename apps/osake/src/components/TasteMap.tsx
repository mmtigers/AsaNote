"use client";

import { BODY, AXIS, LIKED, RATING_LABEL, type Kind, type Rating } from "@/lib/kinds";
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
    <svg viewBox="0 0 320 320" role="group" aria-label="好みの地図" className="w-full">
      <rect x="30" y="30" width="260" height="260" rx="12" fill="var(--map)" stroke="var(--line)" />
      <line x1="160" y1="34" x2="160" y2="286" stroke="var(--line)" strokeDasharray="4 5" />
      <line x1="34" y1="160" x2="286" y2="160" stroke="var(--line)" strokeDasharray="4 5" />
      {pref && (
        <circle cx={px(pref.x)} cy={py(pref.y)} r="48" fill="var(--glow)" fillOpacity=".1" stroke="var(--glow)" strokeWidth="1.2" strokeDasharray="3 4" />
      )}
      {points.map((p) => {
        const { dx, dy } = dotOffset(p.drink.id);
        const cx = px(p.x) + dx;
        const cy = py(p.y) + dy;
        return (
          // 点はボタン(#600)。キーボード(Tab・Enter/Space)と読み上げでも選べる。名前と評価を読み上げる。
          <g
            key={p.drink.id}
            data-testid="taste-dot"
            role="button"
            tabIndex={0}
            aria-label={`${p.drink.name}・${RATING_LABEL[p.tasting.rating]}`}
            className="group cursor-pointer"
            onClick={() => onSelect(p)}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onSelect(p);
              }
            }}
          >
            <circle cx={cx} cy={cy} r="13" fill="transparent" />
            <RatingMark rating={p.tasting.rating} cx={cx} cy={cy} r={9} />
            {/* フォーカス中の点に枠を出す(SVG の中では outline が出ない端末があるため、自前で描く) */}
            <circle cx={cx} cy={cy} r="13" fill="none" stroke="var(--accent-text)" strokeWidth="2" className="opacity-0 group-focus-visible:opacity-100" />
          </g>
        );
      })}
      <text x="30" y="308" fontSize="11" fill="var(--sub)">{left}</text>
      <text x="290" y="308" fontSize="11" fill="var(--sub)" textAnchor="end">{right}</text>
      <text x="26" y="290" fontSize="11" fill="var(--sub)" textAnchor="end">{low}</text>
      <text x="26" y="40" fontSize="11" fill="var(--sub)" textAnchor="end">{high}</text>
    </svg>
  );
}

/**
 * 評価の印(#600)。色だけに頼らず、形でも見分けられるようにする:
 * また飲みたい = 塗りの丸(アクセント色)/ ふつう = 半分塗りの丸(琥珀色)/ もういい = 白抜きの丸。
 * 地図の点と凡例で同じものを使う。
 */
export function RatingMark({ rating, cx, cy, r }: { rating: Rating; cx: number; cy: number; r: number }) {
  if (rating === LIKED) return <circle cx={cx} cy={cy} r={r} fill="var(--accent)" stroke="var(--map)" strokeWidth="2" />;
  if (rating === 2) {
    const inner = r - 1;
    return (
      <>
        <circle cx={cx} cy={cy} r={r} fill="var(--map)" stroke="var(--amber)" strokeWidth="2" />
        {/* 左半分を塗る */}
        <path d={`M ${cx} ${cy - inner} A ${inner} ${inner} 0 0 0 ${cx} ${cy + inner} Z`} fill="var(--amber)" />
      </>
    );
  }
  return <circle cx={cx} cy={cy} r={r} fill="var(--map)" stroke="var(--sub)" strokeWidth="2" />;
}

/** 好みの地図の凡例(#600)。地図の点と同じ色・形の印に、評価の言葉を添える。 */
export function TasteLegend() {
  return (
    <ul aria-label="点の見方" className="flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-[var(--sub)]">
      {([1, 2, 3] as const).map((rating) => (
        <li key={rating} className="inline-flex items-center gap-1.5">
          <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden className="flex-none">
            <RatingMark rating={rating} cx={10} cy={10} r={7} />
          </svg>
          {RATING_LABEL[rating]}
        </li>
      ))}
    </ul>
  );
}
