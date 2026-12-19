"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { matchesChildFilter } from "@note/core/childRecord/childFilter";
import { ChildSwitcher } from "@note/core/childRecord/components/ChildSwitcher";
import { ConfirmDialog } from "@note/core/platform/components/ConfirmDialog";
import { useUndoableDelete } from "@note/core/platform/components/UndoableDelete";
import { deleteRecordMessage } from "@note/core/childRecord/deleteRecordMessage";
import { Skeleton, SkeletonGroup } from "@note/core/platform/components/Skeleton";
import { EmptyState } from "@note/core/platform/components/EmptyState";
import { OUTCOME_OPTIONS, type Outcome } from "@/constants/choices";
import { OUTCOME_BADGE_STYLES, OUTCOME_SOFT_STYLES } from "@/constants/outcomeStyles";
import { useAuth } from "@/lib/auth/AuthProvider";
import { formatDateShort } from "@note/core/platform/date";
import { useChildren } from "@/lib/db/children";
import type { LocalRecord } from "@/lib/db/localDb";
import { canEditRecord } from "@note/core/childRecord/ownership";
import { useRecordPhotos } from "@/lib/db/photos";
import { useRecordsTimeline } from "@/lib/db/queries";
import { deleteRecord } from "@/lib/db/records";
import { useGroupMembers, buildMemberEmailMap } from "@note/core/family/db/groups";
import { ChildName } from "@note/core/family/components/ChildName";
import { useChildAvatarUrls } from "@note/core/family/db/childAvatars";
import { PartnerAvatar } from "@note/core/childRecord/components/PartnerAvatar";
import { useSharedDisplayNames } from "@note/core/family/group/useSharedDisplayNames";
import { RecordFeedback, RecordFeedbackActions, RecordFeedbackBody } from "@note/core/childRecord/components/RecordFeedback";
import { useRecordFeedback, type RecordFeedbackState } from "@note/core/childRecord/useRecordFeedback";
import { buildRecordPreview } from "@/lib/recordPreview";

// 「読んだ」印とコメントの表(定義は supabase/schema.sql)。useRecordFeedback の依存になるのでモジュールレベルに置く。
const FEEDBACK_TABLES = { reads: "evening_record_reads", comments: "evening_record_comments" } as const;

interface RecordCardProps {
  record: LocalRecord;
  child: { name: string; avatar_path?: string | null } | null;
  avatarUrls: Map<string, string>;
  ownerLabel: string | null;
  // パートナーの記録のときだけ渡す(undefined なら自分の記録)。メール未取得は null。
  partnerEmail?: string | null;
  editable: boolean;
  onDelete: () => void;
  currentUserId: string | null;
  memberEmails: Map<string, string | null>;
  /** 家族の呼び名(#545)。 */
  memberNames: ReadonlyMap<string, string> | undefined;
  feedback: RecordFeedbackState;
}

function RecordCard({
  record,
  child,
  avatarUrls,
  ownerLabel,
  partnerEmail,
  editable,
  onDelete,
  currentUserId,
  memberEmails,
  memberNames,
  feedback,
}: RecordCardProps) {
  const photos = useRecordPhotos(record.id);
  const outcome = OUTCOME_OPTIONS.find((o) => o.value === record.outcome);
  const preview = buildRecordPreview({ ...record, photoCount: photos?.length ?? 0 });
  const editHref = `/?date=${record.recordDate}${record.childId ? `&childId=${record.childId}` : ""}`;

  return (
    <li className={`rounded-2xl border border-[var(--line)] p-3.5 ${record.outcome ? OUTCOME_SOFT_STYLES[record.outcome] : "bg-[var(--surface)]"}`}>
      {/* 「読んだ」とコメントはサーバー上の記録に付くので、同期が済んだ記録にだけ出す。 */}
      <RecordFeedback
        disabled={record.syncStatus !== "synced"}
        recordId={record.id}
        currentUserId={currentUserId}
        ownerUserId={record.userId}
        memberEmails={memberEmails}
        memberNames={memberNames}
        reads={feedback.reads.filter((r) => r.recordId === record.id)}
        comments={feedback.comments.filter((c) => c.recordId === record.id)}
        onMarkRead={() => feedback.markRead(record.id)}
        onSaveComment={(body) => feedback.saveComment(record.id, body)}
        onDeleteComment={() => feedback.deleteComment(record.id)}
      >
        <div className="flex items-center justify-between gap-2">
          <p className="text-sm font-bold">
            {formatDateShort(record.recordDate)} {outcome?.emoji} {outcome?.label}
          </p>
          <div className="flex items-center gap-2">
            <p className="flex items-center gap-1.5 text-[12px] text-[var(--sub)]">
              {child && <ChildName name={child.name} url={child.avatar_path ? avatarUrls.get(child.avatar_path) : null} size={16} />}
              {child && ownerLabel && " ・ "}
              {ownerLabel}
              {partnerEmail !== undefined && <PartnerAvatar email={partnerEmail} name={record.userId ? memberNames?.get(record.userId) : null} />}
            </p>
            <RecordFeedbackActions />
          </div>
        </div>
        {preview && <p className="mt-1.5 text-[13px] leading-relaxed">{preview}</p>}
        {editable && (
          // 押せる範囲は高さ 44px、編集と削除の間は 8px 以上あける(#527)。
          <div className="-mb-2 mt-1 flex gap-4 text-xs">
            <Link href={editHref} className="inline-flex min-h-11 items-center font-semibold text-[var(--accent-text)]">
              ✏️ 編集
            </Link>
            <button type="button" onClick={onDelete} className="inline-flex min-h-11 items-center text-[var(--sub)] underline underline-offset-2">
              削除
            </button>
          </div>
        )}
        <RecordFeedbackBody />
      </RecordFeedback>
    </li>
  );
}

export default function TimelinePage() {
  const { session, loading: authLoading } = useAuth();
  const userId = session?.user.id ?? null;
  const records = useRecordsTimeline();
  const children = useChildren();
  const members = useGroupMembers();
  const feedback = useRecordFeedback(FEEDBACK_TABLES);
  const [filterChildId, setFilterChildId] = useState<string | null>(null);
  // 様子の絞り込み(#563。あさノートと同じ形)。null は「すべて」。
  const [filterOutcome, setFilterOutcome] = useState<Outcome | null>(null);
  const [pendingDelete, setPendingDelete] = useState<LocalRecord | null>(null);
  // 消した記録はすぐ一覧から外し、「元に戻す」のトーストが消えるまで本当の削除(写真も)を待つ(#517)。
  const undoable = useUndoableDelete<string>();
  const [deleteError, setDeleteError] = useState(false);
  const pendingPhotos = useRecordPhotos(pendingDelete?.id ?? null);

  const childList = useMemo(() => children ?? [], [children]);
  const childById = useMemo(() => new Map(childList.map((c) => [c.id, c])), [childList]);
  const avatarUrls = useChildAvatarUrls(childList);
  const memberEmails = useMemo(() => buildMemberEmailMap(members), [members]);
  // 家族の呼び名(#545)。ある人は既読・コメント・記録の印に呼び名で出す。
  const memberNames = useSharedDisplayNames(members);
  // 未分類の記録があるときだけ「未分類」の絞り込みを出す(#127)。
  const hasUnassigned = useMemo(() => (records ?? []).some((r) => !r.childId), [records]);
  const visible = useMemo(
    () =>
      (records ?? []).filter(
        (r) =>
          !undoable.hidden.has(r.id) &&
          matchesChildFilter(r.childId, filterChildId) &&
          (filterOutcome === null || r.outcome === filterOutcome)
      ),
    [records, filterChildId, filterOutcome, undoable.hidden]
  );

  return (
    <main className="mx-auto flex max-w-md flex-col gap-4 px-4 pt-6">
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-lg font-bold">これまでの記録</h1>
        <Link href="/settings/data" className="-my-2.5 inline-flex min-h-11 items-center text-xs font-semibold text-[var(--accent-text)] underline underline-offset-2">
          エクスポート
        </Link>
      </div>

      {childList.length >= 2 && (
        <ChildSwitcher childList={childList} selectedId={filterChildId} onSelect={setFilterChildId}
          allowAll
          allowUnassigned={hasUnassigned}
        />
      )}

      {/* 様子の絞り込み(#563)。選んでいるものは、色に加えて ✓ と aria-pressed でも伝える(#528)。押せる高さは 44px(#527)。 */}
      <div className="flex flex-wrap gap-1" role="group" aria-label="様子でしぼり込む">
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
              filterOutcome === o.value ? OUTCOME_BADGE_STYLES[o.value] : "bg-[var(--surface-2)] text-[var(--sub)]"
            }`}
          >
            {filterOutcome === o.value && <span aria-hidden="true" className="mr-1">✓</span>}
            {o.emoji} {o.shortLabel}
          </button>
        ))}
      </div>

      {records === undefined || authLoading ? (
        <SkeletonGroup className="flex flex-col gap-3">
          <Skeleton className="h-20 w-full" />
          <Skeleton className="h-20 w-full" />
        </SkeletonGroup>
      ) : visible.length === 0 ? (
        // 絞り込みで0件なら絞り込みをはずすボタン、記録が無ければ記録する画面へのボタンを出す(#542。あさノートと同じ形)。
        records.length > 0 ? (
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
            description="今夜のようすを記録すると、ここに日付の新しい順に並びます。"
            action={{ label: "記録する", href: "/" }}
          />
        )
      ) : (
        <ul className="flex flex-col gap-3">
          {visible.map((r) => {
            const own = !r.userId || r.userId === userId;
            return (
              <RecordCard
                key={r.id}
                record={r}
                child={r.childId ? (childById.get(r.childId) ?? null) : null}
                avatarUrls={avatarUrls}
                ownerLabel={own ? null : (r.userId ? memberNames?.get(r.userId) : undefined) ?? "パートナー"}
                partnerEmail={own ? undefined : r.userId ? memberEmails.get(r.userId) : null}
                editable={canEditRecord(r, userId, authLoading)}
                onDelete={() => setPendingDelete(r)}
                currentUserId={userId}
                memberEmails={memberEmails}
                memberNames={memberNames}
                feedback={feedback}
              />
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
        open={pendingDelete !== null}
        message={
          pendingDelete
            ? deleteRecordMessage({
                recordDate: pendingDelete.recordDate,
                childName: pendingDelete.childId ? childById.get(pendingDelete.childId)?.name : null,
                withPhotos: (pendingPhotos?.length ?? 0) > 0,
              })
            : ""
        }
        confirmLabel="記録を削除する"
        cancelLabel="やめる"
        onConfirm={() => {
          const target = pendingDelete;
          setPendingDelete(null);
          if (!target) return;
          setDeleteError(false);
          undoable.remove({
            key: target.id,
            message: "記録を削除しました",
            commit: () => deleteRecord(target.id),
            onError: () => setDeleteError(true),
          });
        }}
        onCancel={() => setPendingDelete(null)}
      />
    </main>
  );
}
