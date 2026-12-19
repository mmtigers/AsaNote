"use client";

import type { Check } from "@/lib/progress";

// 方眼紙の1行。丸を押すと済み/まだが切り替わる。編集できるときは右に ✕。
export function CheckLine({ check, onToggle, onRemove }: { check: Check; onToggle: () => void; onRemove?: () => void }) {
  const done = !!check.doneOn;
  return (
    <div className="flex min-h-12 items-center gap-3">
      <button
        type="button"
        role="checkbox"
        aria-checked={done}
        aria-label={check.text}
        onClick={onToggle}
        className="flex min-h-12 flex-1 items-center gap-3 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
      >
        <span
          aria-hidden="true"
          className={`flex h-[26px] w-[26px] flex-none items-center justify-center rounded-full border-2 border-[var(--accent)] text-[15px] ${done ? "bg-[var(--accent-strong)] text-[var(--accent-ink)]" : ""}`}
        >
          {done ? "✓" : ""}
        </span>
        <span className={`min-w-0 flex-1 ${done ? "text-[var(--sub)] line-through" : ""}`}>{check.text}</span>
      </button>
      {onRemove && (
        <button type="button" aria-label={`「${check.text}」を消す`} onClick={onRemove} className="px-2 py-3 text-[var(--sub)]">
          ✕
        </button>
      )}
    </div>
  );
}
