"use client";

import { CUPS_LABEL, type Cups } from "@/lib/kinds";
import { monthGrid, shiftMonth, type MonthStats } from "@/lib/stats";

const WEEK = ["日", "月", "火", "水", "木", "金", "土"];
// 量(1杯・2〜3杯・たくさん)を、マスの塗りの濃さで表す。
const FILL: Record<number, string> = { 1: "color-mix(in srgb, var(--accent) 25%, transparent)", 2: "color-mix(in srgb, var(--accent) 55%, transparent)", 3: "var(--accent)" };
// 塗りの濃さだけでは量が分からない人のために、日付の読み上げ名と title に量を入れ、下に凡例を出す(#528)。
const LEGEND: readonly Cups[] = [1, 2, 3];

/** 飲んだ日のカレンダー(SPEC §5.3)。色の付いた日だけタップできる。 */
export function Calendar({
  month,
  stats,
  selectedDay,
  marked,
  canGoForward,
  onMonth,
  onDay,
}: {
  month: string;
  stats: MonthStats;
  selectedDay: string | null;
  marked: string | null;
  canGoForward: boolean;
  onMonth: (ym: string) => void;
  onDay: (date: string | null) => void;
}) {
  const grid = monthGrid(month);
  const [y, m] = month.split("-");
  return (
    <section aria-label="飲んだ日" className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-3">
      <div className="mb-2 flex items-center justify-between">
        <button type="button" aria-label="前の月" onClick={() => onMonth(shiftMonth(month, -1))} className="h-11 w-11 rounded-full text-lg text-[var(--sub)]">‹</button>
        <p className="text-sm font-bold">{y}年{Number(m)}月</p>
        <button type="button" aria-label="次の月" disabled={!canGoForward} onClick={() => onMonth(shiftMonth(month, 1))} className="h-11 w-11 rounded-full text-lg text-[var(--sub)] disabled:opacity-30">›</button>
      </div>
      <div className="grid grid-cols-7 gap-1 text-center text-[13px] text-[var(--sub)]">
        {WEEK.map((w) => (
          <span key={w}>{w}</span>
        ))}
        {Array.from({ length: grid.blanks }, (_, i) => (
          <span key={`b${i}`} />
        ))}
        {grid.dates.map((date) => {
          const cups = stats.days.get(date);
          const day = Number(date.slice(8));
          const ring = date === selectedDay || date === marked ? "outline outline-2 outline-[var(--ink)]" : "";
          if (!cups) return <span key={date} className="flex h-11 items-center justify-center text-[13px] text-[var(--sub)]">{day}</span>;
          return (
            <button
              key={date}
              type="button"
              aria-label={`${Number(m)}月${day}日 ${CUPS_LABEL[cups]}`}
              title={CUPS_LABEL[cups]}
              aria-pressed={date === selectedDay}
              onClick={() => onDay(date === selectedDay ? null : date)}
              // 押せる範囲は行の高さ 44px、塗りの丸は今の大きさのまま(core の MonthCalendar と同じ形。#651)。
              // 飲んだ日は塗りの濃さだけでなく、太字と下線でも分かるようにする(#528)。
              className="flex h-11 items-center justify-center text-[13px] font-bold underline underline-offset-2"
            >
              <span className={`flex h-8 w-8 items-center justify-center rounded-md ${ring}`} style={{ background: FILL[cups] }}>
                {day}
              </span>
            </button>
          );
        })}
      </div>
      <ul aria-label="塗りの見かた" className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[12px] text-[var(--sub)]">
        {LEGEND.map((cups) => (
          <li key={cups} className="flex items-center gap-1">
            <span aria-hidden="true" className="h-3 w-3 rounded-sm border border-[var(--line)]" style={{ background: FILL[cups] }} />
            {CUPS_LABEL[cups]}
          </li>
        ))}
      </ul>
      <p className="mt-1 text-xs text-[var(--sub)]">
        {stats.dayCount}日 · 約{Number.isInteger(stats.cupsApprox) ? stats.cupsApprox : stats.cupsApprox.toFixed(1)}杯
      </p>
    </section>
  );
}
