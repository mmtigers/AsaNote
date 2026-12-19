"use client";

import { useRouter } from "next/navigation";
import type { ReactNode } from "react";

/**
 * 画面の下に固定するバー。左「← もどる」・右の操作を 1 : 1.4 の幅で並べる(高さ 52px。ほかのノートの BackBar と同じ形)。
 * 親指で押しやすいよう、足す・直す・叶った画面ではこのバーが下のタブの代わりに出る(AppBottomNav は隠す)。
 * notice は、ボタンのすぐ上に出す1行(保存ボタンが押せない理由など)。
 */
export function BackBar({ backHref = "/", notice, children }: { backHref?: string; notice?: ReactNode; children?: ReactNode }) {
  const router = useRouter();
  return (
    <div className="fixed inset-x-0 bottom-0 z-40 border-t border-[var(--line)] bg-[var(--surface)] [padding-bottom:env(safe-area-inset-bottom)]">
      {/* ボタンのすぐ上に出す1行(押せない理由など。#585) */}
      {notice && <div className="mx-auto max-w-md px-4 pt-2">{notice}</div>}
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
