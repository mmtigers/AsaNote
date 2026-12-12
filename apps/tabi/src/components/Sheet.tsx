"use client";

import { useEffect, type ReactNode } from "react";

// 下から出るシート(項目の詳細・追加)。背景を押すか Esc で閉じる。
export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-end bg-black/40" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-label={title} className="mx-auto max-h-[88vh] w-full max-w-md overflow-auto rounded-t-[22px] bg-[var(--surface)] px-4 pt-5 pb-8">
        {children}
        <div className="sticky bottom-0 -mx-4 mt-4 bg-[var(--surface)] px-4 pt-2">
          <button type="button" onClick={onClose} className="h-[52px] w-full rounded-xl border border-[var(--line)] bg-[var(--surface)] font-bold">
            ← もどる
          </button>
        </div>
      </div>
    </div>
  );
}
