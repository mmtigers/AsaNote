"use client";

import type { ReactNode } from "react";

/** 画面の下に固定するバー。左「← もどる」・右の操作を 1 : 1.4 の幅で並べる(高さ 52px。docs/SPEC.md §5)。 */
export function BackBar({ onBack, children }: { onBack: () => void; children?: ReactNode }) {
  return (
    <div className="fixed inset-x-0 bottom-0 z-40 border-t border-[var(--line)] bg-[var(--surface)] [padding-bottom:env(safe-area-inset-bottom)]">
      <div className="mx-auto grid max-w-md grid-cols-[1fr_1.4fr] gap-2 px-4 py-2">
        <button type="button" onClick={onBack} className="h-[52px] rounded-xl border border-[var(--line)] bg-[var(--surface)] font-bold">
          ← もどる
        </button>
        {children}
      </div>
    </div>
  );
}

export function PrimaryButton({ onClick, disabled, children }: { onClick: () => void; disabled?: boolean; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="h-[52px] rounded-xl bg-[var(--accent-strong)] font-bold text-[var(--accent-ink)] disabled:opacity-50"
    >
      {children}
    </button>
  );
}
