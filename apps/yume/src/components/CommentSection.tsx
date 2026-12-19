"use client";

import { useEffect, useRef, useState } from "react";
import { reportHandledError } from "@note/core/platform/clientErrors";
import { AutoGrowTextarea } from "@note/core/platform/components/AutoGrowTextarea";
import { ConfirmDialog } from "@note/core/platform/components/ConfirmDialog";
import { describeErrorForUser } from "@note/core/platform/errors";
import {
  MAX_COMMENT_LENGTH,
  addComment,
  commentAuthor,
  deleteComment,
  formatCommentDate,
  isEdited,
  updateComment,
  validateCommentBody,
  type DreamComment,
} from "@/lib/db/comments";
import { clearCommentDraft, loadCommentDraft, saveCommentDraft } from "@/lib/dreamDraft";
import { OFFLINE_UNAVAILABLE, useOffline } from "@/lib/offlineState";
import type { LoadedComments } from "@/lib/useDreamComments";

const FIELD = "w-full rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 py-2 text-base leading-relaxed";
// 直す・消す。文字は小さいまま、押せる範囲を 44px にする(#527)。
const SMALL_BUTTON = "inline-flex min-h-11 min-w-11 flex-none items-center justify-center text-[12px] text-[var(--sub)] underline disabled:opacity-60";

/**
 * ゆめの詳細のコメント欄(docs/SPEC.md §7.2)。古い順に並べ、いちばん下に入力欄を置く(§11 Y46)。
 * 自分のコメントにだけ「直す」「消す」を出す(Y47)。直したコメントには「(直した)」と出す(Y48)。
 * 送る前の書きかけは、この端末にゆめごとに残す(Y49)。通知は作らない(§1)。
 */
export function CommentSection({
  itemId,
  me,
  names,
  currentYear,
  loaded,
  error: loadError,
  reload,
}: {
  itemId: string;
  me: string;
  /** 利用者の id → 呼び名。 */
  names: ReadonlyMap<string, string>;
  currentYear: number;
  /** コメントと今の家族。読み込み中は null。 */
  loaded: LoadedComments | null;
  error: string | null;
  reload: () => Promise<void>;
}) {
  const offline = useOffline();
  const [text, setText] = useState(() => loadCommentDraft(me, itemId));
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  const [removing, setRemoving] = useState<DreamComment | null>(null);
  const [removeError, setRemoveError] = useState<string | null>(null);
  // 送るたびに新しい id を決める。通信が切れて再試行しても、二重に足されない(§9.3)。
  const pendingId = useRef<string | null>(null);

  // 書きかけを端末に残す(空になったら消す)。
  useEffect(() => {
    saveCommentDraft(me, itemId, text);
  }, [me, itemId, text]);

  async function send() {
    const problem = validateCommentBody(text);
    if (problem) {
      setError(problem);
      return;
    }
    setSending(true);
    setError(null);
    pendingId.current ??= crypto.randomUUID();
    try {
      await addComment(pendingId.current, itemId, text);
    } catch (e) {
      console.error(e);
      reportHandledError("save/yume-comment-create", e);
      // 書いた文字は残したまま知らせる。
      setError(describeErrorForUser(e, "送れませんでした。もう一度お試しください。"));
      setSending(false);
      return;
    }
    pendingId.current = null;
    setText("");
    clearCommentDraft(me, itemId);
    await reload();
    setSending(false);
  }

  async function saveEdit() {
    if (!editing) return;
    const problem = validateCommentBody(editing.text);
    if (problem) {
      setEditError(problem);
      return;
    }
    setSavingEdit(true);
    setEditError(null);
    try {
      await updateComment(editing.id, editing.text);
    } catch (e) {
      console.error(e);
      reportHandledError("save/yume-comment-update", e);
      setEditError(describeErrorForUser(e, "直せませんでした。もう一度お試しください。"));
      setSavingEdit(false);
      return;
    }
    setEditing(null);
    await reload();
    setSavingEdit(false);
  }

  async function remove() {
    const target = removing;
    if (!target) return;
    setRemoving(null);
    setRemoveError(null);
    try {
      await deleteComment(target.id);
    } catch (e) {
      console.error(e);
      reportHandledError("delete/yume-comment", e);
      setRemoveError(describeErrorForUser(e, "消せませんでした。もう一度お試しください。"));
      return;
    }
    if (editing?.id === target.id) setEditing(null);
    await reload();
  }

  const comments = loaded?.comments ?? [];

  return (
    <section aria-label="コメント" className="flex flex-col gap-2.5 rounded-2xl border border-[var(--line)] bg-[var(--surface)] px-4 py-3.5">
      <h3 className="text-[15px] font-bold">
        コメント
        {loaded && <span className="ml-1.5 text-[13px] font-medium text-[var(--sub)]">{comments.length}</span>}
      </h3>

      {loaded === null ? (
        <div role="status" aria-busy="true" aria-label="コメントを読み込んでいます" className="h-12 motion-safe:animate-pulse rounded-xl bg-[var(--surface-2)]">
          <span className="sr-only">コメントを読み込んでいます</span>
        </div>
      ) : (
        comments.length > 0 && (
          <ul className="flex flex-col gap-2.5">
            {comments.map((c) => {
              const mine = c.userId !== null && c.userId === me;
              const author = commentAuthor(c.userId, me, names, loaded.memberIds);
              const former = author === "元メンバー";
              const isEditing = editing?.id === c.id;
              return (
                <li key={c.id} className="flex flex-col gap-1 rounded-xl bg-[var(--surface-2)] px-3 py-2 text-sm">
                  <div className="flex items-baseline justify-between gap-2 text-[12px] font-bold text-[var(--sub)]">
                    <span className={former ? "opacity-80" : undefined}>{author}</span>
                    <span className="flex flex-none items-baseline gap-1.5 font-medium">
                      <span>
                        {formatCommentDate(c.createdAt, currentYear)}
                        {isEdited(c) && <small className="ml-1">(直した)</small>}
                      </span>
                      {mine && !isEditing && (
                        <>
                          <button
                            type="button"
                            className={SMALL_BUTTON}
                            aria-label="自分のコメントを直す"
                            disabled={savingEdit || offline}
                            onClick={() => {
                              setEditing({ id: c.id, text: c.body });
                              setEditError(null);
                            }}
                          >
                            直す
                          </button>
                          <button
                            type="button"
                            className={`${SMALL_BUTTON} text-[var(--danger)]`}
                            aria-label="自分のコメントを消す"
                            disabled={offline}
                            onClick={() => setRemoving(c)}
                          >
                            消す
                          </button>
                        </>
                      )}
                    </span>
                  </div>
                  {isEditing && editing ? (
                    <div className="flex flex-col gap-2">
                      <AutoGrowTextarea
                        rows={1}
                        maxLength={MAX_COMMENT_LENGTH}
                        value={editing.text}
                        aria-label="コメントを直す"
                        onChange={(e) => {
                          setEditing({ id: editing.id, text: e.target.value });
                          setEditError(null);
                        }}
                        className={FIELD}
                      />
                      {editError && (
                        <p role="alert" className="text-xs text-[var(--danger)]">
                          {editError}
                        </p>
                      )}
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setEditing(null)}
                          disabled={savingEdit}
                          className="rounded-full border border-[var(--line)] bg-[var(--surface)] px-3.5 py-1.5 text-[13px] font-bold text-[var(--sub)] disabled:opacity-60"
                        >
                          やめる
                        </button>
                        <button
                          type="button"
                          onClick={() => void saveEdit()}
                          disabled={savingEdit || !editing.text.trim()}
                          className="rounded-full bg-[var(--accent-strong)] px-3.5 py-1.5 text-[13px] font-bold text-[var(--accent-ink)] disabled:opacity-60"
                        >
                          {savingEdit ? "保存しています…" : "保存"}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <p className={`break-words whitespace-pre-wrap${former ? " opacity-80" : ""}`}>{c.body}</p>
                  )}
                </li>
              );
            })}
          </ul>
        )
      )}

      {loadError && <p className="text-xs text-[var(--danger)]">{loadError}</p>}
      {removeError && (
        <p role="alert" className="text-xs text-[var(--danger)]">
          {removeError}
        </p>
      )}

      <div className="flex items-end gap-2">
        <AutoGrowTextarea
          rows={1}
          maxLength={MAX_COMMENT_LENGTH}
          value={text}
          aria-label="コメント"
          placeholder={`ひとこと(${MAX_COMMENT_LENGTH}文字まで)`}
          onChange={(e) => {
            setText(e.target.value);
            setError(null);
          }}
          className={`min-w-0 flex-1 ${FIELD}`}
        />
        <button
          type="button"
          onClick={() => void send()}
          disabled={offline || sending || !text.trim()}
          className="h-[42px] flex-none rounded-full bg-[var(--accent-strong)] px-4 text-sm font-bold text-[var(--accent-ink)] disabled:opacity-60"
        >
          {sending ? "送っています…" : "送る"}
        </button>
      </div>
      {offline && <p className="text-xs text-[var(--sub)]">{OFFLINE_UNAVAILABLE}</p>}
      {error && (
        <p role="alert" className="text-xs text-[var(--danger)]">
          {error}
        </p>
      )}

      <ConfirmDialog
        title="コメントを消しますか"
        tone="danger"
        open={removing !== null}
        message="このコメントを消しますか?元に戻せません。"
        confirmLabel="消す"
        onConfirm={() => void remove()}
        onCancel={() => setRemoving(null)}
      />
    </section>
  );
}
