"use client";

import { useState } from "react";
import { DiscardChangesDialog, DISCARD_CONFIRM_LABEL } from "@note/core/platform/components/UnsavedChanges";

interface OtherDraftNoticeProps {
  /** 「◯◯さんの12月18日(木)の入力途中があります」 */
  message: string;
  /** いま開いている記録の入力を変えたか(変えていれば、そちらを開く前に確かめる)。 */
  isDirty: () => boolean;
  onOpen: () => void;
  onDiscard: () => void;
}

// 記録の画面で、別の日・別の子の入力途中が残っていることの知らせ(#552)。
// 下書きは1つしか持てないので、どちらかを選ぶまで、その入力途中は上書き・削除しない(useDraftPersistence)。
// 見た目は、ホームの入力途中の知らせ(DraftResumeNotice)にそろえる。
export function OtherDraftNotice({ message, isDirty, onOpen, onDiscard }: OtherDraftNoticeProps) {
  const [asking, setAsking] = useState<"discard" | "open" | null>(null);

  function handleOpen() {
    if (isDirty()) setAsking("open");
    else onOpen();
  }

  return (
    <div
      role="status"
      className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl border border-[var(--line)] bg-[var(--surface)] px-4 py-3 text-sm text-[var(--ink)]"
    >
      <span className="min-w-0 flex-1">
        {message}
        <span className="mt-0.5 block text-[12px] text-[var(--sub)]">この画面の記録とは別の下書きです。</span>
      </span>
      <span className="flex flex-none gap-2">
        <button
          type="button"
          onClick={() => setAsking("discard")}
          className="min-h-11 rounded-full bg-[var(--surface-2)] px-4 text-sm font-semibold text-[var(--ink)]"
        >
          {DISCARD_CONFIRM_LABEL}
        </button>
        <button
          type="button"
          onClick={handleOpen}
          className="min-h-11 rounded-full bg-[var(--accent-strong)] px-4 text-sm font-bold text-[var(--accent-ink)]"
        >
          そちらを開く
        </button>
      </span>
      <DiscardChangesDialog
        open={asking !== null}
        message={asking === "open" ? "いま開いている記録の、保存していない入力は消えます。" : "入力途中の下書きを消します。"}
        onDiscard={() => {
          const action = asking;
          setAsking(null);
          if (action === "open") onOpen();
          else onDiscard();
        }}
        onCancel={() => setAsking(null)}
      />
    </div>
  );
}
