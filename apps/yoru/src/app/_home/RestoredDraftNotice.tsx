"use client";

import { useEffect } from "react";
import { formatDateLabel } from "@note/core/platform/date";

// 起動時に入力途中(下書き)を開いたときに出す一言(#570)。前の夜の書きかけに、今夜の記録のつもりで
// 書き足さないよう、どの日の入力かを知らせる。今日の下書きなら日付は付けない。
export function restoredDraftMessage(recordDate: string, today: string): string {
  return recordDate === today ? "入力途中を開きました" : `${formatDateLabel(recordDate)}の入力途中を開きました`;
}

/** 数秒で消える(フォームで何か操作したときも、呼び出し側で消す)。 */
export const RESTORED_DRAFT_NOTICE_MS = 8000;

export function RestoredDraftNotice({
  message,
  onDismiss,
  durationMs = RESTORED_DRAFT_NOTICE_MS,
}: {
  message: string;
  onDismiss: () => void;
  durationMs?: number;
}) {
  useEffect(() => {
    const timer = setTimeout(onDismiss, durationMs);
    return () => clearTimeout(timer);
  }, [onDismiss, durationMs]);

  return (
    <p role="status" className="rounded-2xl bg-[var(--accent-soft)] px-4 py-2.5 text-[13px] font-semibold text-[var(--accent-text)]">
      📝 {message}
    </p>
  );
}
