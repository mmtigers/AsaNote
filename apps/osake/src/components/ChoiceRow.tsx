"use client";

import type { ReactNode } from "react";

export interface Choice<T extends string | number> {
  value: T;
  label: ReactNode;
}

// 1つ選ぶ、横に並んだボタン(スライダーはわかりにくいので使わない。SPEC §4)。
// grow = true のとき、右へ行くほど大きくなる丸を付ける(5段階の味)。
export function ChoiceRow<T extends string | number>({
  label,
  value,
  options,
  onChange,
  grow = false,
  columns,
}: {
  label: string;
  value: T | null;
  options: readonly Choice<T>[];
  onChange: (value: T) => void;
  grow?: boolean;
  columns?: number;
}) {
  const cols = columns ?? options.length;
  return (
    <div role="radiogroup" aria-label={label} className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
      {options.map((o, i) => {
        const on = o.value === value;
        return (
          <button
            key={String(o.value)}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(o.value)}
            className={`flex min-h-[48px] flex-col items-center justify-center gap-1 rounded-[10px] border px-1 py-1.5 text-center text-[13px] leading-tight ${
              on ? "border-[var(--accent)] bg-[var(--accent-soft)] font-bold text-[var(--accent-text)]" : "border-[var(--line)] bg-[var(--surface)]"
            }`}
          >
            {grow && (
              <span
                aria-hidden
                className={`rounded-full ${on ? "bg-[var(--accent)]" : "bg-[var(--line)]"}`}
                style={{ width: 6 + i * 3, height: 6 + i * 3 }}
              />
            )}
            <span>{o.label}</span>
          </button>
        );
      })}
    </div>
  );
}
