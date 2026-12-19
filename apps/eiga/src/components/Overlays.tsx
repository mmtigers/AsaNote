"use client";

import { MovieEditor } from "@/components/MovieEditor";
import { OmakaseSheet } from "@/components/OmakaseSheet";
import { RankSheet } from "@/components/RankSheet";
import { RecordSheet } from "@/components/RecordSheet";
import { WatchPage } from "@/components/WatchPage";
import { useUi } from "@/lib/UiProvider";

// 開いている全画面・シートを1つだけ描く。key で、別の映画・別の種類に変わったら中身を作り直す。
export function Overlays() {
  const { overlay: o } = useUi();
  if (!o) return null;
  switch (o.kind) {
    case "movie":
      return <MovieEditor key={`m-${o.movieId ?? "new"}`} movieId={o.movieId} initialTitle={o.title} />;
    case "record":
      return o.movieId === null ? <RecordSheet key={`r-new-${o.title}`} movieId={null} newTitle={o.title} /> : <RecordSheet key={`r-${o.movieId}`} movieId={o.movieId} />;
    case "watch":
      return <WatchPage key={`w-${o.watchId}`} watchId={o.watchId} />;
    case "rank":
      return <RankSheet key={`k-${o.movieId}`} movieId={o.movieId} />;
    case "omakase":
      return <OmakaseSheet key="o" movieIds={o.movieIds} />;
  }
}
