"use client";

import { useState } from "react";
import { PrimaryButton, PlainButton, Sheet } from "@/components/ui";
import { useEiga } from "@/lib/EigaProvider";
import { useUi } from "@/lib/UiProvider";

// 観たい映画の中から1本をおまかせで選ぶ。
export function OmakaseSheet({ movieIds }: { movieIds: string[] }) {
  const { data } = useEiga();
  const { open, close } = useUi();
  const [i, setI] = useState(() => Math.floor(Math.random() * Math.max(movieIds.length, 1)));
  const movie = data.movies.find((m) => m.id === movieIds[i]);
  if (!movie) return null;
  return (
    <Sheet title="おまかせで選ぶ" onClose={close}>
      <p className="text-[13px] text-[var(--sub)]">今日はこれはどう?</p>
      <p className="hand my-3 text-center text-[26px]">{movie.title}</p>
      <div className="flex gap-2.5">
        {movieIds.length > 1 && (
          <PrimaryButton ghost className="flex-1" onClick={() => setI((i + 1 + Math.floor(Math.random() * (movieIds.length - 1))) % movieIds.length)}>
            べつのを
          </PrimaryButton>
        )}
        <PrimaryButton className="flex-1" onClick={() => open({ kind: "record", movieId: movie.id })}>
          これを観る
        </PrimaryButton>
      </div>
      <div className="mt-2 text-center">
        <PlainButton onClick={close}>やめる</PlainButton>
      </div>
    </Sheet>
  );
}
