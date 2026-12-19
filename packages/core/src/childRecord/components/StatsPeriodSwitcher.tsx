"use client";

import { STATS_PERIOD_OPTIONS, type StatsPeriod } from "../stats/period";

// 傾向の集計の期間の切り替え(#546)。子どもの切り替え(ChildSwitcher)と同じ形の丸いボタンを並べる。
// 選んでいる期間は色だけでなく aria-pressed と「✓」でも分かるようにする。
export function StatsPeriodSwitcher({ value, onChange }: { value: StatsPeriod; onChange: (next: StatsPeriod) => void }) {
  return (
    <div role="group" aria-label="集計する期間" className="flex items-center gap-1.5">
      <span className="mr-1 text-[12px] text-[var(--sub)]" aria-hidden>
        期間
      </span>
      {STATS_PERIOD_OPTIONS.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(o.value)}
            className={`min-h-9 flex-none rounded-full px-3.5 py-1.5 text-[13px] font-semibold ${
              on ? "bg-[var(--accent-strong)] text-[var(--accent-ink)]" : "bg-[var(--surface-2)] text-[var(--sub)]"
            }`}
          >
            {on && <span aria-hidden>✓ </span>}
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
