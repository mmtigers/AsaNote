"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { reportHandledError } from "@note/core/platform/clientErrors";
import { ConfirmDialog } from "@note/core/platform/components/ConfirmDialog";
import { describeErrorForUser } from "@note/core/platform/errors";
import { Balloon } from "@/components/Balloon";
import { deleteDream } from "@/lib/db/dreams";
import { clearDreamDraft } from "@/lib/dreamDraft";
import { colorOf, emojiOf, labelText, whenText, type AgePerson, type Dream } from "@/lib/dreams";

/**
 * ゆめの詳細(docs/SPEC.md §6)。上にその風船、下に中身。削除は家族の誰でもできる(確認つき)。
 * 写真・リンク(§13 の 7)、叶った(8)、コメント(9)は、これから足す。
 */
export function DreamDetail({
  dream,
  people,
  names,
  me,
}: {
  dream: Dream;
  people: readonly AgePerson[];
  names: ReadonlyMap<string, string>;
  me: string;
}) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function remove() {
    setConfirming(false);
    setDeleting(true);
    setError(null);
    try {
      await deleteDream(dream.id);
    } catch (e) {
      console.error(e);
      reportHandledError("delete/yume-item", e);
      setError(describeErrorForUser(e, "削除できませんでした。もう一度お試しください。"));
      setDeleting(false);
      return;
    }
    clearDreamDraft(me, dream.id);
    router.replace("/");
  }

  const tagTone = dream.label === "family" ? "bg-[var(--accent-soft)] text-[var(--accent)]" : "bg-[var(--amber-soft)] text-[var(--amber)]";

  return (
    <main className="mx-auto flex max-w-md flex-col gap-3 px-4 pt-4">
      <article className="flex flex-col gap-3 rounded-2xl border border-[var(--line)] bg-[var(--surface)] px-4 pb-4">
        <div className="relative -mx-4 h-28 overflow-hidden rounded-t-2xl bg-[linear-gradient(180deg,color-mix(in_srgb,var(--accent)_26%,var(--bg)),var(--surface))]">
          <div className="yume-cloud" style={{ left: "16%", top: 22, width: 54, height: 14 }} />
          <span className="absolute bottom-2 left-1/2 -translate-x-1/2">
            <Balloon color={colorOf(dream)} emoji={emojiOf(dream)} motion="floating" />
          </span>
        </div>
        <h2 className="text-xl leading-snug font-bold break-words">{dream.title}</h2>
        <dl className="grid grid-cols-[5.5em_1fr] gap-x-2 gap-y-1.5 text-sm">
          <dt className="text-[13px] font-bold text-[var(--sub)]">いつごろ</dt>
          <dd>{whenText(dream.when, people)}</dd>
          <dt className="text-[13px] font-bold text-[var(--sub)]">誰の夢か</dt>
          <dd>
            <span className={`rounded-full px-2 py-px text-[11px] font-bold ${tagTone}`}>{labelText(dream, names)}</span>
          </dd>
          {dream.memo && (
            <>
              <dt className="text-[13px] font-bold text-[var(--sub)]">メモ</dt>
              <dd className="break-words whitespace-pre-wrap">{dream.memo}</dd>
            </>
          )}
        </dl>
      </article>

      {error && (
        <p role="alert" className="rounded-xl bg-[var(--holiday-soft)] px-4 py-3 text-sm text-[var(--holiday)]">
          {error}
        </p>
      )}

      <button
        type="button"
        onClick={() => setConfirming(true)}
        disabled={deleting}
        className="self-center p-2 text-[13px] text-[var(--holiday)] underline disabled:opacity-60"
      >
        {deleting ? "削除しています…" : "このゆめを削除する"}
      </button>
      <ConfirmDialog
        open={confirming}
        message={`「${dream.title}」を削除しますか?家族の一覧からも消え、元に戻せません。`}
        onConfirm={() => void remove()}
        onCancel={() => setConfirming(false)}
      />
    </main>
  );
}
