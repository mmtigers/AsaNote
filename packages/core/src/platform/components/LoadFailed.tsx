"use client";

import { useState } from "react";

// 最初の読み込みに失敗したときの表示(#529)。空のデータで「まだありません」を出すと、記録が消えたように見えるので、
// 一覧・空の状態の文言の代わりに、失敗したことと「もう一度読み込む」だけを出す。
// (一度読めたあとの失敗は、今のデータを出したまま、上にエラーを出す。こちらは使わない。)

export const LOAD_FAILED_MESSAGE = "読み込めませんでした。通信のよい場所で、もう一度お試しください。";

export function LoadFailed({ message, onRetry }: { message?: string | null; onRetry: () => void | Promise<unknown> }) {
  const [retrying, setRetrying] = useState(false);
  return (
    <section role="alert" className="flex flex-col items-center gap-3 rounded-2xl bg-[var(--danger-soft)] px-4 py-6 text-center text-sm text-[var(--danger)]">
      <p>{LOAD_FAILED_MESSAGE}</p>
      {message && message !== LOAD_FAILED_MESSAGE && <p className="text-[13px]">{message}</p>}
      <button
        type="button"
        disabled={retrying}
        onClick={async () => {
          setRetrying(true);
          try {
            await onRetry();
          } finally {
            setRetrying(false);
          }
        }}
        className="min-h-11 rounded-full bg-[var(--accent-strong)] px-5 text-sm font-bold text-[var(--accent-ink)] disabled:opacity-60"
      >
        {retrying ? "読み込んでいます…" : "もう一度読み込む"}
      </button>
    </section>
  );
}
