"use client";

import { useRouter } from "next/navigation";
import type { ReactNode } from "react";

/**
 * 画面の下に固定するバー。左「← もどる」・右の操作を 1 : 1.4 の幅で並べる(高さ 52px。ほかのノートの BackBar と同じ形)。
 * 親指で押しやすいよう、足す・直す画面ではこのバーが下のタブの代わりに出る(AppBottomNav は隠す)。
 */
export function BackBar({ backHref = "/", children }: { backHref?: string; children?: ReactNode }) {
  const router = useRouter();
  return (
    <div className="fixed inset-x-0 bottom-0 z-40 border-t border-[var(--line)] bg-[var(--surface)] [padding-bottom:env(safe-area-inset-bottom)]">
      <div className={`mx-auto grid max-w-md gap-2 px-4 py-2 ${children ? "grid-cols-[1fr_1.4fr]" : "grid-cols-1"}`}>
        <button
          type="button"
          onClick={() => (window.history.length > 1 ? router.back() : router.push(backHref))}
          className="h-[52px] rounded-xl border border-[var(--line)] bg-[var(--surface)] font-bold text-[var(--sub)]"
        >
          ← もどる
        </button>
        {children}
      </div>
    </div>
  );
}
