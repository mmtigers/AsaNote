"use client";

import type { ReactNode } from "react";
import { BottomSheet } from "@note/core/platform/components/Dialog";

// 下から出るシート。開いたときのフォーカス・閉じ込め・戻し先・Esc・背面のスクロールの固定は core の BottomSheet が受け持つ(#525)。
// たびノートは、親指の届く下に「← もどる」を置く(見た目だけをここで足す)。
export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <BottomSheet title={title} onClose={onClose}>
      {children}
      <div className="sticky bottom-0 -mx-4 mt-4 bg-[var(--surface)] px-4 pt-2">
        <button type="button" onClick={onClose} className="h-[52px] w-full rounded-xl border border-[var(--line)] bg-[var(--surface)] font-bold">
          ← もどる
        </button>
      </div>
    </BottomSheet>
  );
}
