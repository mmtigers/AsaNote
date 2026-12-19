"use client";

import { parseDateInputValue } from "../date";

// 記録の入力途中に日付が変わったとき、画面の上に出す知らせ(#551)。
// 入力中の日付は勝手に動かさず、今日の記録にするか、このまま前の日の記録を続けるかを選んでもらう。
export function DayRolloverNotice({
  today,
  onMoveToToday,
  onKeep,
}: {
  /** 新しい今日("YYYY-MM-DD")。 */
  today: string;
  onMoveToToday: () => void;
  onKeep: () => void;
}) {
  const d = parseDateInputValue(today);
  return (
    <div
      role="status"
      aria-live="polite"
      className="mb-3 rounded-2xl border border-[var(--line)] bg-[var(--surface)] px-4 py-3 text-sm text-[var(--ink)] shadow-sm print:hidden"
    >
      <p className="font-medium">日付が変わりました。今日({d.getMonth() + 1}月{d.getDate()}日)の記録にしますか？</p>
      <p className="mt-1 text-xs text-[var(--sub)]">入力した内容はそのまま残ります。</p>
      <div className="mt-2 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={onMoveToToday}
          className="min-h-11 rounded-full bg-[var(--accent-strong)] px-4 text-sm font-medium text-[var(--accent-ink)]"
        >
          今日にする
        </button>
        <button
          type="button"
          onClick={onKeep}
          className="min-h-11 rounded-full border border-[var(--line)] px-4 text-sm font-medium text-[var(--ink)]"
        >
          このまま続ける
        </button>
      </div>
    </div>
  );
}
