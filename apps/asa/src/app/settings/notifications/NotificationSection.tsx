"use client";

import type { NotificationSettingsAdmin } from "./useNotificationSettings";

// 「通知」セクションの表示専用コンポーネント(#3-2)。
// 状態と操作は useNotificationSettings が持ち、ここは組み立てだけを行う。
export function NotificationSection({ admin }: { admin: NotificationSettingsAdmin }) {
  if (!admin.supported) {
    return (
      <section className="flex flex-col gap-2 rounded-2xl bg-[var(--surface-2)] p-4">
        <h2 className="text-sm font-semibold text-[var(--sub)]">通知</h2>
        <p className="text-xs text-[var(--sub)]">
          お使いのブラウザはプッシュ通知に対応していません。
        </p>
      </section>
    );
  }

  return (
    <section className="flex flex-col gap-3 rounded-2xl bg-[var(--surface-2)] p-4">
      <h2 className="text-sm font-semibold text-[var(--sub)]">通知</h2>
      <p className="text-xs text-[var(--sub)]">
        指定した時刻に、その日まだ記録が無ければリマインド通知します(記録済みなら届きません)。
        また、パートナーがきろくを新しく追加したときや、コメントしたときにお知らせします。
      </p>

      <label className="flex items-center justify-between gap-3 rounded-xl bg-[var(--surface)] px-4 py-3 text-sm">
        <span>未入力日のリマインド通知</span>
        <input
          type="checkbox"
          role="switch"
          checked={admin.enabled}
          disabled={admin.loading || admin.saving}
          onChange={(event) => void admin.setEnabled(event.target.checked)}
          className="h-5 w-5 accent-[var(--accent)]"
        />
      </label>

      <label className="flex items-center justify-between gap-3 rounded-xl bg-[var(--surface)] px-4 py-3 text-sm">
        <span>パートナーがきろくを追加したとき</span>
        <input
          type="checkbox"
          role="switch"
          checked={admin.notifyPartnerRecord}
          disabled={admin.loading || admin.saving}
          onChange={(event) => void admin.setNotifyPartnerRecord(event.target.checked)}
          className="h-5 w-5 accent-[var(--accent)]"
        />
      </label>

      <label className="flex items-center justify-between gap-3 rounded-xl bg-[var(--surface)] px-4 py-3 text-sm">
        <span>パートナーがコメントしたとき</span>
        <input
          type="checkbox"
          role="switch"
          checked={admin.notifyPartnerComment}
          disabled={admin.loading || admin.saving}
          onChange={(event) => void admin.setNotifyPartnerComment(event.target.checked)}
          className="h-5 w-5 accent-[var(--accent)]"
        />
      </label>

      <label className="flex items-center justify-between gap-3 rounded-xl bg-[var(--surface)] px-4 py-3 text-sm">
        <span>連絡メモの下書きができたとき</span>
        <input
          type="checkbox"
          role="switch"
          checked={admin.notifyLiaisonMemo}
          disabled={admin.loading || admin.saving}
          onChange={(event) => void admin.setNotifyLiaisonMemo(event.target.checked)}
          className="h-5 w-5 accent-[var(--accent)]"
        />
      </label>

      <div className="flex items-center gap-3 rounded-xl bg-[var(--surface)] px-4 py-3 text-sm">
        <label htmlFor="reminder-time" className="flex-1">
          通知時刻
        </label>
        <input
          id="reminder-time"
          type="time"
          value={admin.reminderTime}
          disabled={admin.loading || admin.saving}
          onChange={(event) => void admin.setReminderTime(event.target.value)}
          className="rounded-lg border border-[var(--line)] bg-[var(--surface-2)] px-2.5 py-1.5 text-base font-medium tabular-nums outline-none"
        />
      </div>
    </section>
  );
}
