"use client";

import { useState } from "react";
import { reportHandledError } from "@note/core/platform/clientErrors";
import { describeErrorForUser } from "@note/core/platform/errors";
import { ConfirmDialog } from "@note/core/platform/components/ConfirmDialog";
import { FullPage, PlainButton } from "@/components/ui";
import { KIDS_LABELS, RATING_LABELS } from "@/components/Ticket";
import { deleteWatch, removeFromRanking } from "@/lib/db/store";
import { useEiga } from "@/lib/EigaProvider";
import { PLACE_LABELS, WITH_LABELS } from "@/lib/types";
import { useUi } from "@/lib/UiProvider";

// 観た記録の詳細(自分だけが見られる)。消すと、その映画の記録が無くなったときランキングからも外す。
export function WatchPage({ watchId }: { watchId: string }) {
  const { data, userId, reload } = useEiga();
  const { open, close } = useUi();
  const watch = data.watches.find((w) => w.id === watchId);
  const movie = watch ? data.movies.find((m) => m.id === watch.movieId) : undefined;
  const [problem, setProblem] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);

  if (!watch || !movie) return null;

  async function remove() {
    setConfirming(false);
    if (!watch || !userId) return;
    try {
      await deleteWatch(watch.id);
      if (!data.watches.some((w) => w.movieId === watch.movieId && w.id !== watch.id)) await removeFromRanking(userId, watch.movieId);
      await reload();
      close();
    } catch (e) {
      console.error(e);
      reportHandledError("delete/eiga-watch", e);
      setProblem(describeErrorForUser(e, "消せませんでした"));
    }
  }

  return (
    <FullPage title={`${movie.title}の観た記録`} onClose={close} action={{ label: "映画を見る", onClick: () => open({ kind: "movie", movieId: movie.id }) }}>
      <h3 className="hand my-2 text-[26px] leading-[1.35]">{movie.title}</h3>
      {problem && (
        <p role="alert" className="mb-2 rounded-xl bg-[var(--danger-soft)] px-4 py-3 text-sm text-[var(--danger)]">
          {problem}
        </p>
      )}
      <dl className="grid grid-cols-[6rem_1fr] gap-y-2 text-[15px]">
        <dt className="text-[var(--sub)]">観た日</dt>
        <dd>{watch.watchedOn.replace(/-/g, ".")}</dd>
        <dt className="text-[var(--sub)]">どこで</dt>
        <dd>
          {PLACE_LABELS[watch.place]}
          {watch.venue ? `(${watch.venue})` : ""}
        </dd>
        <dt className="text-[var(--sub)]">誰と</dt>
        <dd>{WITH_LABELS[watch.withWhom]}</dd>
        {watch.rating && (
          <>
            <dt className="text-[var(--sub)]">どうだった</dt>
            <dd>{RATING_LABELS[watch.rating]}</dd>
          </>
        )}
        {watch.kidsReaction && (
          <>
            <dt className="text-[var(--sub)]">子どもの反応</dt>
            <dd>{KIDS_LABELS[watch.kidsReaction]}</dd>
          </>
        )}
        {watch.comment && (
          <>
            <dt className="text-[var(--sub)]">ひとこと</dt>
            <dd>{watch.comment}</dd>
          </>
        )}
      </dl>
      <div className="mt-5">
        <PlainButton onClick={() => setConfirming(true)}>この記録を消す</PlainButton>
      </div>
      <ConfirmDialog
        open={confirming}
        title="この記録を消しますか?"
        message={`「${movie.title}」を${watch.watchedOn.replace(/-/g, ".")}に観た記録を消します。元に戻せません。`}
        confirmLabel="記録を消す"
        tone="danger"
        onConfirm={() => void remove()}
        onCancel={() => setConfirming(false)}
      />
    </FullPage>
  );
}
