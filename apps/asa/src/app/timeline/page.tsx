"use client";

import Link from "next/link";
import { useState } from "react";
import { matchesChildFilter } from "@note/core/childRecord/childFilter";
import { ChildSwitcher } from "@note/core/childRecord/components/ChildSwitcher";
import { ChildName } from "@note/core/family/components/ChildName";
import { useChildAvatarUrls } from "@note/core/family/db/childAvatars";
import { useUndoableDelete } from "@note/core/platform/components/UndoableDelete";
import { deleteRecordMessage } from "@note/core/childRecord/deleteRecordMessage";
import { ConfirmDialog } from "@note/core/platform/components/ConfirmDialog";
import { PartnerAvatar } from "@note/core/childRecord/components/PartnerAvatar";
import { useSharedDisplayNames } from "@note/core/family/group/useSharedDisplayNames";
import { RecordFeedback, RecordFeedbackActions, RecordFeedbackBody } from "@note/core/childRecord/components/RecordFeedback";
import { SkeletonList } from "@note/core/platform/components/Skeleton";
import { EmptyState } from "@note/core/platform/components/EmptyState";
import { useAuth } from "@/lib/auth/AuthProvider";
import { useChildren } from "@/lib/db/children";
import { buildMemberEmailMap, useGroupMembers } from "@note/core/family/db/groups";
import { canEditRecord, isOwnRecord } from "@note/core/childRecord/ownership";
import { useRecordFeedback } from "@note/core/childRecord/useRecordFeedback";
import { deleteRecord } from "@/lib/db/records";
import { useRecordsTimeline } from "@/lib/db/queries";
import type { LocalRecord } from "@/lib/db/localDb";
import { OUTCOME_OPTIONS, type Outcome } from "@/constants/choices";
import { formatDateShort } from "@note/core/platform/date";
import { wakeTimeLabel } from "@/lib/wakeTime";
import { departTimeLabel } from "@/lib/departTime";

// 「読んだ」印とコメントの表(定義は supabase/schema.sql)。useRecordFeedback の依存になるのでモジュールレベルに置く。
const FEEDBACK_TABLES = { reads: "record_reads", comments: "record_comments" } as const;

const OUTCOME_BADGE_STYLES = {
  accent: "bg-[var(--accent-soft)] text-[var(--accent-text)]",
  amber: "bg-[var(--amber-soft)] text-[var(--amber-text)]",
  calm: "bg-[var(--calm-soft)] text-[var(--calm-text)]",
} as const;

// フィルタボタン専用の短縮ラベル。記録カードのバッジ本体や入力フォームでは
// OUTCOME_OPTIONS.label(正式名称)をそのまま使い、ここだけ1行に収まる長さにする。
const OUTCOME_FILTER_LABELS: Record<Outcome, string> = {
  smooth: "スムーズ",
  reluctant: "行き渋り",
  absent: "休み",
};

// 旧フォーム(〜v1)の記録には引き渡し先・同行者のみ入っていることがあるため、
// その名残として表示する。新しい記録では通常つかない。
function legacyBadge(record: LocalRecord): string | null {
  if (record.handoff && record.handoff !== "なし") return `${record.handoff}に引き渡し`;
  if (record.companion) return `${record.companion}登校`;
  return null;
}

export default function TimelinePage() {
  const { session, loading: authLoading } = useAuth();
  const records = useRecordsTimeline();
  const members = useGroupMembers();
  const emailMap = buildMemberEmailMap(members);
  // 家族の呼び名(#545)。ある人は既読・コメント・記録の印に呼び名で出す。
  const memberNames = useSharedDisplayNames(members);
  const feedback = useRecordFeedback(FEEDBACK_TABLES);
  const children = useChildren();
  // タイムラインの絞り込みはホーム画面の「今記録している子」とは独立させ、常に
  // 「すべて」から始める(子どもを追加した直後に、既存の未分類の記録が見えなくなるのを防ぐ)。
  const [filterChildId, setFilterChildId] = useState<string | null>(null);
  // 表示フィルタ(スムーズ/行き渋り/行かなかった)。単一選択で、子ども切替と同じ
  // 「常にすべてから始める」方針に揃える。
  const [filterOutcome, setFilterOutcome] = useState<Outcome | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<LocalRecord | null>(null);
  // 消した記録はすぐ一覧から外し、「元に戻す」のトーストが消えるまで本当の削除を待つ(#517)。
  const undoable = useUndoableDelete<string>();
  // カードに子どもの名前(顔写真つき)を出す(子どもが1人のときも出す)。
  const childMap = new Map((children ?? []).map((c) => [c.id, c]));
  const avatarUrls = useChildAvatarUrls(children);
  const [deleteError, setDeleteError] = useState(false);
  // 未分類の記録があるときだけ「未分類」の絞り込みを出す(#127)。
  const hasUnassigned = records?.some((r) => !r.childId) ?? false;

  const visibleRecords = records?.filter(
    (r) =>
      !undoable.hidden.has(r.id) &&
      matchesChildFilter(r.childId, filterChildId) &&
      (filterOutcome === null || r.outcome === filterOutcome)
  );

  function handleConfirmDelete() {
    const target = deleteTarget;
    setDeleteTarget(null);
    if (!target) return;
    setDeleteError(false);
    undoable.remove({
      key: target.id,
      message: "記録を削除しました",
      commit: () => deleteRecord(target.id),
      onError: () => setDeleteError(true),
    });
  }

  return (
    <main className="mx-auto flex max-w-md flex-col gap-3 px-4 pt-6">
      <header className="flex items-start justify-between gap-3">
        <h1 className="text-lg font-bold">これまでの記録</h1>
        <Link
          href="/settings/data"
          className="-my-2.5 inline-flex min-h-11 flex-none items-center whitespace-nowrap text-xs text-[var(--accent-text)] underline underline-offset-2"
        >
          📄 エクスポート
        </Link>
      </header>

      {children && children.length > 1 && (
        <ChildSwitcher childList={children} selectedId={filterChildId} onSelect={setFilterChildId}
          allowAll
          allowUnassigned={hasUnassigned}
        />
      )}

      {/* 選んでいる絞り込みは、色に加えて ✓ と aria-pressed でも伝える(#528)。押せる高さは 44px(#527)。 */}
      <div className="flex flex-wrap gap-1">
        <button
          type="button"
          onClick={() => setFilterOutcome(null)}
          aria-pressed={filterOutcome === null}
          className={`inline-flex min-h-11 flex-none items-center rounded-full px-3 text-[13px] font-semibold ${
            filterOutcome === null
              ? "bg-[var(--accent-strong)] text-[var(--accent-ink)]"
              : "bg-[var(--surface-2)] text-[var(--sub)]"
          }`}
        >
          {filterOutcome === null && <span aria-hidden="true" className="mr-1">✓</span>}
          すべて
        </button>
        {OUTCOME_OPTIONS.map((o) => (
          <button
            key={o.value}
            type="button"
            onClick={() => setFilterOutcome(o.value)}
            aria-pressed={filterOutcome === o.value}
            className={`inline-flex min-h-11 flex-none items-center whitespace-nowrap rounded-full px-3 text-[13px] font-semibold ${
              filterOutcome === o.value ? OUTCOME_BADGE_STYLES[o.color] : "bg-[var(--surface-2)] text-[var(--sub)]"
            }`}
          >
            {filterOutcome === o.value && <span aria-hidden="true" className="mr-1">✓</span>}
            {o.emoji} {OUTCOME_FILTER_LABELS[o.value]}
          </button>
        ))}
      </div>

      {visibleRecords === undefined ? (
        <SkeletonList rows={4} />
      ) : visibleRecords.length === 0 ? (
        // 絞り込みで0件なら絞り込みをはずすボタン、記録が無ければ記録する画面へのボタンを出す(#542)。
        records && records.length > 0 ? (
          <EmptyState
            title="この条件に一致する記録がありません。"
            action={{
              label: "しぼり込みをはずす",
              onClick: () => {
                setFilterOutcome(null);
                setFilterChildId(null);
              },
            }}
          />
        ) : (
          <EmptyState
            title="まだ記録がありません。"
            description="毎朝のようすを記録すると、ここに日付の新しい順に並びます。"
            action={{ label: "記録する", href: "/" }}
          />
        )
      ) : (
        <ul className="flex flex-col gap-2.5">
          {visibleRecords.map((record) => {
            // own は表示系(パートナーのアバター)用。編集・削除は authLoading 中に
            // 出してはいけないので canEditRecord で別に判定する(#62)。
            const own = isOwnRecord(record, session?.user.id, authLoading);
            const canEdit = canEditRecord(record, session?.user.id, authLoading);
            const outcome = OUTCOME_OPTIONS.find((o) => o.value === record.outcome);
            const legacy = legacyBadge(record);
            // 出発時刻の区分(「8時過ぎ」など)。起床と同じ形のチップで出す(#560)。未入力・読めない値は出さない。
            const departLabel = departTimeLabel(record.departTime);
            const allTags = [
              ...record.wakeTags,
              ...record.triggerTags,
              ...record.reasonTags,
              ...record.responseTags,
            ];
            const editHref = record.childId
              ? `/?date=${record.recordDate}&childId=${record.childId}`
              : `/?date=${record.recordDate}`;
            return (
              <li
                key={record.id}
                className="relative rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3.5 py-3"
              >
                {/* 「読んだ」とコメントはサーバー上の記録に付くので、同期が済んだ記録にだけ出す。 */}
                <RecordFeedback
                  disabled={record.syncStatus !== "synced"}
                  recordId={record.id}
                  currentUserId={session?.user.id}
                  ownerUserId={record.userId}
                  memberEmails={emailMap}
                  memberNames={memberNames}
                  reads={feedback.reads.filter((r) => r.recordId === record.id)}
                  comments={feedback.comments.filter((c) => c.recordId === record.id)}
                  onMarkRead={() => feedback.markRead(record.id)}
                  onSaveComment={(body) => feedback.saveComment(record.id, body)}
                  onDeleteComment={() => feedback.deleteComment(record.id)}
                >
                  <div className="mb-1.5 flex flex-wrap items-center gap-2">
                    <span className="whitespace-nowrap text-sm font-bold">{formatDateShort(record.recordDate)}</span>
                    {outcome && (
                      <span
                        className={`whitespace-nowrap rounded-full px-2.5 py-1 text-[12px] font-bold ${OUTCOME_BADGE_STYLES[outcome.color]}`}
                      >
                        {outcome.emoji} {outcome.label}
                      </span>
                    )}
                    {record.childId && childMap.has(record.childId) && (
                      <span className="whitespace-nowrap rounded-full bg-[var(--surface-2)] py-1 pl-1.5 pr-2.5 text-[12px] font-bold text-[var(--sub)]">
                        <ChildName
                          name={childMap.get(record.childId)!.name}
                          url={avatarUrls.get(childMap.get(record.childId)!.avatar_path ?? "")}
                          size={16}
                        />
                      </span>
                    )}
                    {!own && <PartnerAvatar email={emailMap.get(record.userId ?? "")} name={memberNames?.get(record.userId ?? "")} />}
                    {/* 編集・削除を隣接配置する(#2-1)。誤タップを防ぐため gap-3 で間隔を空ける。押せる範囲は 44px(#527)。 */}
                    <div className="ml-auto flex flex-none items-center gap-3">
                      <RecordFeedbackActions />
                      {canEdit && (
                        <Link
                          href={editHref}
                          aria-label={`${formatDateShort(record.recordDate)}の記録を編集する`}
                          className="-my-2.5 inline-flex min-h-11 min-w-11 items-center justify-center rounded-full text-base leading-none text-[var(--sub)]"
                        >
                          ✏️
                        </Link>
                      )}
                      {canEdit && (
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(record)}
                          aria-label={`${formatDateShort(record.recordDate)}の記録を削除する`}
                          className="-my-2.5 inline-flex min-h-11 min-w-11 items-center justify-center rounded-full text-base leading-none text-[var(--sub)]"
                        >
                          🗑
                        </button>
                      )}
                    </div>
                  </div>
                  {record.memo && (
                    <p className="mb-2 text-[13px] leading-relaxed text-[var(--ink)] last:mb-0">{record.memo}</p>
                  )}
                  {(record.wakeTime || departLabel || legacy || allTags.length > 0) && (
                    <div className="flex flex-wrap gap-1.5 last:mb-0">
                      {record.wakeTime && (
                        <span className="whitespace-nowrap rounded-full bg-[var(--surface-2)] px-2.5 py-1 text-[12px] text-[var(--sub)]">
                          {wakeTimeLabel(record.wakeTime) ?? record.wakeTime}起床
                        </span>
                      )}
                      {departLabel && (
                        <span className="whitespace-nowrap rounded-full bg-[var(--surface-2)] px-2.5 py-1 text-[12px] text-[var(--sub)]">
                          {departLabel}出発
                        </span>
                      )}
                      {legacy && (
                        <span className="whitespace-nowrap rounded-full bg-[var(--surface-2)] px-2.5 py-1 text-[12px] font-bold text-[var(--sub)]">
                          {legacy}
                        </span>
                      )}
                      {allTags.map((tag, i) => (
                        <span
                          key={`${tag}-${i}`}
                          className="rounded-full bg-[var(--surface-2)] px-2.5 py-1 text-[12px] text-[var(--sub)]"
                        >
                          {tag}
                        </span>
                      ))}
                    </div>
                  )}
                  <RecordFeedbackBody />
                </RecordFeedback>
              </li>
            );
          })}
        </ul>
      )}

      {feedback.error && (
        <p role="alert" className="rounded-xl bg-[var(--danger-soft)] px-4 py-3 text-sm text-[var(--danger)]">
          {feedback.error}
        </p>
      )}

      {deleteError && (
        <p role="alert" className="rounded-xl bg-[var(--danger-soft)] px-4 py-3 text-sm text-[var(--danger)]">
          削除できませんでした。もう一度お試しください。
        </p>
      )}

      <ConfirmDialog
        title="記録を削除しますか"
        tone="primary"
        confirmLabel="記録を削除する"
        open={!!deleteTarget}
        message={
          deleteTarget
            ? deleteRecordMessage({
                recordDate: deleteTarget.recordDate,
                childName: deleteTarget.childId ? childMap.get(deleteTarget.childId)?.name : null,
              })
            : ""
        }
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </main>
  );
}
