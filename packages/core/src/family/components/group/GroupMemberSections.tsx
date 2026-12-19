"use client";

import type { GroupAdmin } from "../../group/useGroupAdmin";
import { ConfirmDialog } from "../../../platform/components/ConfirmDialog";

/** メンバー一覧に出す名前。呼び名があれば呼び名、無ければメールアドレス(#545)。 */
export function memberLabel(member: { user_id: string; email: string | null }, displayNames?: ReadonlyMap<string, string>): string {
  return displayNames?.get(member.user_id)?.trim() || member.email || "メンバー";
}

// グループに属しているときの表示(メンバー・招待コード・脱退)(#62)。
export function GroupMemberSections({
  admin,
  currentUserId,
  displayNames,
  leaveMessage = "グループを抜けますか？実行後は相手の記録がすぐに見えなくなります。この操作は取り消せません。",
}: {
  admin: GroupAdmin;
  currentUserId: string;
  /**
   * メンバーの呼び名(user_id → 呼び名。#545)。ゆめ・ごはん・いえ・お酒・えいが・たびは各アプリの表から、
   * あさ・よる・かざる・かでんは共通表 user_profiles(listSharedDisplayNames)から読んで渡す。
   * 呼び名がある人は呼び名で、無い人だけメールアドレスで並べる。
   */
  displayNames?: ReadonlyMap<string, string>;
  /** 「グループを抜ける」の確認の文言。アプリに合った文言を渡せる(既定はあさノート・よるノートの文言)。 */
  leaveMessage?: string;
}) {
  return (
    <>
      <section className="flex flex-col gap-3 rounded-2xl bg-[var(--surface-2)] p-4">
        <h2 className="text-sm font-semibold text-[var(--sub)]">メンバー</h2>
        <ul className="flex flex-col gap-2">
          {admin.members.map((member) => (
            <li
              key={member.user_id}
              className="flex items-center justify-between rounded-xl bg-[var(--surface)] px-4 py-3 text-sm"
            >
              <span>{memberLabel(member, displayNames)}</span>
              {member.user_id === currentUserId && (
                <span className="text-xs text-[var(--accent-text)]">あなた</span>
              )}
            </li>
          ))}
        </ul>
      </section>

      <section className="flex flex-col gap-3 rounded-2xl bg-[var(--surface-2)] p-4">
        <h2 className="text-sm font-semibold text-[var(--sub)]">招待コード</h2>
        {admin.invite ? (
          <>
            <p className="text-center text-2xl font-bold tracking-[0.3em]">{admin.invite.code}</p>
            <p className="text-xs text-[var(--sub)]">
              24時間以内に入力すると参加できます(1回のみ使用可)。
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => void admin.shareInvite()}
                className="flex-1 rounded-full bg-[var(--accent-strong)] py-3 text-sm font-semibold text-[var(--accent-ink)]"
              >
                共有する
              </button>
              <button
                type="button"
                onClick={() => void admin.issueInvite()}
                disabled={admin.issuingInvite}
                className="flex-1 rounded-full bg-[var(--surface)] border border-[var(--line)] py-3 text-sm font-semibold text-[var(--ink)] disabled:opacity-60"
              >
                {admin.issuingInvite ? "発行中..." : "新しく発行する"}
              </button>
            </div>
            {admin.shareCopied && (
              <span className="text-center text-xs text-[var(--accent-text)]">コピーしました</span>
            )}
          </>
        ) : (
          <button
            type="button"
            onClick={() => void admin.issueInvite()}
            disabled={admin.issuingInvite}
            className="rounded-full bg-[var(--accent-strong)] py-3 text-sm font-semibold text-[var(--accent-ink)] disabled:opacity-60"
          >
            {admin.issuingInvite ? "発行中..." : "招待コードを発行する"}
          </button>
        )}
      </section>

      <button
        type="button"
        onClick={admin.requestLeave}
        disabled={admin.leaving}
        className="rounded-full bg-[var(--surface-2)] py-3 text-sm font-semibold text-[var(--danger)] disabled:opacity-60"
      >
        {admin.leaving ? "処理中..." : "グループを抜ける"}
      </button>

      <ConfirmDialog
        title="グループを抜けますか"
        tone="danger"
        open={admin.confirmingLeave}
        message={leaveMessage}
        confirmLabel="抜ける"
        onConfirm={() => void admin.confirmLeave()}
        onCancel={admin.cancelLeave}
      />
    </>
  );
}
