"use client";

import { useState } from "react";
import { reportHandledError } from "@note/core/platform/clientErrors";
import { describeErrorForUser } from "@note/core/platform/errors";
import { ConfirmDialog } from "@note/core/platform/components/ConfirmDialog";
import { useToast } from "@note/core/platform/components/Toast";
import { FullPage, PlainButton, PrimaryButton } from "@/components/ui";
import { KIDS_LABELS, RATING_LABELS } from "@/components/Ticket";
import { deleteWatch, placeInRanking, removeFromRanking } from "@/lib/db/store";
import { useEiga } from "@/lib/EigaProvider";
import { PLACE_LABELS, WITH_LABELS } from "@/lib/types";
import { useUi } from "@/lib/UiProvider";

// 観た記録の詳細(自分だけが見られる)。消すと、その映画の記録が無くなったときランキングからも外す。
// その映画の順位(「🏆 いまN位」/「まだ順位なし」)と、ランキングから外す・順位をつける・もう一度観た を出す(docs/SPEC.md §5.2。#607)。
export function WatchPage({ watchId }: { watchId: string }) {
  const { data, userId, reload, setError } = useEiga();
  const { open, close } = useUi();
  const toast = useToast();
  const watch = data.watches.find((w) => w.id === watchId);
  const movie = watch ? data.movies.find((m) => m.id === watch.movieId) : undefined;
  const [problem, setProblem] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);

  if (!watch || !movie) return null;
  const rankIndex = data.rank.indexOf(movie.id);

  // ランキングから外す。順位をつけ直せば戻せるので確認は出さず、知らせに「元に戻す」を付ける(元の位置に入れ直す)。
  async function unrank() {
    if (!userId || !movie || rankIndex < 0) return;
    const id = movie.id;
    const at = rankIndex;
    setBusy(true);
    setProblem(null);
    try {
      await removeFromRanking(userId, id);
      await reload();
      toast("ランキングから外しました", {
        action: {
          label: "元に戻す",
          onClick: () => {
            void (async () => {
              try {
                await placeInRanking(userId, id, at);
                await reload();
              } catch (e) {
                console.error(e);
                reportHandledError("save/eiga-rank-undo", e);
                setError(describeErrorForUser(e, "順位を元に戻せませんでした"));
              }
            })();
          },
        },
      });
    } catch (e) {
      console.error(e);
      reportHandledError("delete/eiga-rank", e);
      setProblem(describeErrorForUser(e, "ランキングから外せませんでした"));
    } finally {
      setBusy(false);
    }
  }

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
    <FullPage title={`${movie.title}の観た記録`} onClose={close} error={problem} action={{ label: "🎫 もう一度観た", onClick: () => open({ kind: "record", movieId: movie.id }) }}>
      <h3 className="hand my-2 text-[26px] leading-[1.35]">{movie.title}</h3>
      <div className="mb-4 flex flex-wrap items-center gap-2.5 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3.5 py-2.5">
        <p className="flex-1 font-bold">{rankIndex >= 0 ? `🏆 いま${rankIndex + 1}位` : "まだ順位なし"}</p>
        {rankIndex >= 0 ? (
          <PrimaryButton ghost disabled={busy} onClick={() => void unrank()}>
            ランキングから外す
          </PrimaryButton>
        ) : (
          <PrimaryButton ghost onClick={() => open({ kind: "rank", movieId: movie.id })}>
            順位をつける
          </PrimaryButton>
        )}
      </div>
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
      <div className="mt-5 flex flex-wrap items-center gap-2">
        <PrimaryButton ghost onClick={() => open({ kind: "movie", movieId: movie.id })}>
          映画を見る
        </PrimaryButton>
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
