"use client";

import type { Check } from "@/lib/progress";

// 方眼紙の1行。丸を押すと済み/まだが切り替わる。編集できるときは右に ✕。
// readOnly(過去の年)のときは、押しても何も起きないことが見て分かるよう薄く出し、読み上げでも使えない状態(aria-disabled)と伝える(#597)。
export function CheckLine({ check, onToggle, onRemove, readOnly = false }: { check: Check; onToggle: () => void; onRemove?: () => void; readOnly?: boolean }) {
  const done = !!check.doneOn;
  return (
    <div className="flex min-h-12 items-center gap-3">
      <button
        type="button"
        role="checkbox"
        aria-checked={done}
        aria-label={check.text}
        aria-disabled={readOnly || undefined}
        onClick={readOnly ? undefined : onToggle}
        className={`flex min-h-12 flex-1 items-center gap-3 text-left ${readOnly ? "cursor-default opacity-60" : ""}`}
      >
        <span
          aria-hidden="true"
          className={`flex h-[26px] w-[26px] flex-none items-center justify-center rounded-full border-2 text-[15px] ${readOnly ? "border-dashed border-[var(--sub)]" : "border-[var(--accent)]"} ${done ? (readOnly ? "bg-[var(--surface-2)] text-[var(--ink)]" : "bg-[var(--accent-strong)] text-[var(--accent-ink)]") : ""}`}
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
