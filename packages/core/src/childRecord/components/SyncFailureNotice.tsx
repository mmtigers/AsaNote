"use client";

import { BottomNotice } from "../../platform/components/Toast";

// 同期(push/pull)が連続して失敗しているときだけ、画面下部に軽く知らせる。
// オフラインファーストが売りのアプリなので、同期の信頼性が見えることを優先する。
//
// 表示だけを持つ。失敗中かどうか・閉じたときの処理は、アプリごとの同期状態(syncStatus)から渡す。
export function SyncFailureNotice({ failing, onDismiss }: { failing: boolean; onDismiss: () => void }) {
  if (!failing) return null;

  const notice = (fixed: boolean) => (
    <div
      role="status"
      aria-live="polite"
      className={`${fixed ? "fixed bottom-28 left-1/2 z-30 w-[calc(100%-2rem)] -translate-x-1/2" : "pointer-events-auto w-full"} flex max-w-sm items-center justify-between gap-3 rounded-2xl bg-[var(--ink)] px-4 py-2 text-[13px] font-medium text-[var(--bg)] shadow-lg print:hidden`}
    >
      <span>⚠️ 同期がうまくいっていません。電波の良い場所で確認してください。</span>
      <button
        type="button"
        onClick={onDismiss}
        className="shrink-0 whitespace-nowrap underline underline-offset-2"
      >
        閉じる
      </button>
    </div>
  );

  // トーストと同じ置き場に縦に積み、重ならないようにする(#524)。置き場が無ければ、これまでどおり画面の下に固定する。
  return <BottomNotice fallback={notice(true)}>{notice(false)}</BottomNotice>;
}
