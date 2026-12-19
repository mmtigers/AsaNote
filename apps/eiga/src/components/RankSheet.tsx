"use client";

import { useEffect, useRef, useState } from "react";
import { reportHandledError } from "@note/core/platform/clientErrors";
import { useToast } from "@note/core/platform/components/Toast";
import { PrimaryButton, PlainButton, Sheet } from "@/components/ui";
import { placeInRanking } from "@/lib/db/store";
import { useEiga } from "@/lib/EigaProvider";
import { answer, isDone, midIndex, questionsLeft, startInsert } from "@/lib/ranking";
import { useUi } from "@/lib/UiProvider";

// 初めて観た映画を、2択を繰り返してランキングに入れる(docs/SPEC.md §6)。
export function RankSheet({ movieId }: { movieId: string }) {
  const { data, userId, reload } = useEiga();
  const { close } = useUi();
  const toast = useToast();
  const movie = data.movies.find((m) => m.id === movieId);
  const [state, setState] = useState(() => startInsert(data.rank.filter((id) => id !== movieId && data.movies.some((m) => m.id === id))));
  const [failed, setFailed] = useState(false);
  const placing = useRef(false);

  const done = isDone(state);
  useEffect(() => {
    if (!done || placing.current || !userId) return;
    placing.current = true;
    (async () => {
      try {
        await placeInRanking(userId, movieId, state.lo);
        await reload();
        toast(`${state.lo + 1}位に入りました`);
        close();
      } catch (e) {
        console.error(e);
        reportHandledError("save/eiga-rank", e);
        placing.current = false;
        setFailed(true);
      }
    })();
  }, [done, state.lo, userId, movieId, reload, close, toast]);

  if (!movie) return null;
  const other = data.movies.find((m) => m.id === state.list[midIndex(state)]);
  return (
    <Sheet title="ランキングに入れる" onClose={close}>
      {failed ? (
        <>
          <p className="my-2 text-[var(--danger)]">順位を保存できませんでした。</p>
          <PrimaryButton onClick={() => setState({ ...state })}>もう一度</PrimaryButton>
        </>
      ) : done || !other ? (
        <p className="my-4 text-center text-[var(--sub)]">ランキングに入れています…</p>
      ) : (
        <>
          <p className="text-[13px] text-[var(--sub)]">ランキングのどこに入れる?(あと{questionsLeft(state)}回)</p>
          <h3 className="hand my-2 text-[20px]">どっちがよかった?</h3>
          {/* 2つは同じ見た目にする(見た目の強いほうが選ばれやすく、順位が片寄らないように。#611)。並びは、今回観た映画が上。 */}
          <div className="flex flex-col gap-2.5">
            <PrimaryButton ghost onClick={() => setState(answer(state, true))}>
              {movie.title}
            </PrimaryButton>
            <PrimaryButton ghost onClick={() => setState(answer(state, false))}>
              {other.title}
            </PrimaryButton>
          </div>
          <div className="mt-2 text-center">
            <PlainButton onClick={close}>あとで決める</PlainButton>
          </div>
        </>
      )}
    </Sheet>
  );
}
