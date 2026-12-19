import { KIDS_LABELS, RATING_LABELS } from "@/components/Ticket";
import type { EigaData } from "./db/store";
import { PLACE_LABELS, STAGE_LABELS, WITH_LABELS, type Child } from "./types";

/**
 * 書き出しの中身(人が読める形。#603)。
 * - movies: 自分が登録した映画(観たい・観たの両方。家族が登録した映画は含めない)
 * - watches: 自分の観た記録(観た日の古い順。題名つき。家族の映画を観た記録も含む)
 * - ranking: 自分のランキング(1位から順の題名)
 * 子どもへのオススメは、子どもの名前で書く(名前が分からない子は書かない)。
 */
export function exportText(data: EigaData, children: readonly Child[], userId: string): string {
  const titleOf = new Map(data.movies.map((m) => [m.id, m.title]));
  const nameOf = new Map(children.map((k) => [k.id, k.name]));
  const watched = new Set(data.watches.map((w) => w.movieId));
  const out = {
    app: "えいがノート",
    exportedAt: new Date().toISOString(),
    movies: data.movies
      .filter((m) => m.createdBy === userId)
      .map((m) => ({
        title: m.title,
        status: watched.has(m.id) ? "観た" : "観たい",
        genres: m.genres,
        releaseOn: m.releaseOn,
        memo: m.memo,
        recommendFamily: m.recommendFamily,
        kidRecommends: Object.entries(m.kidRecommends).flatMap(([childId, stage]) => {
          const child = nameOf.get(childId);
          return child ? [{ child, stage: STAGE_LABELS[stage] }] : [];
        }),
      })),
    watches: [...data.watches]
      .sort((a, b) => a.watchedOn.localeCompare(b.watchedOn) || a.createdAt.localeCompare(b.createdAt))
      .map((w) => ({
        title: titleOf.get(w.movieId) ?? "",
        watchedOn: w.watchedOn,
        place: PLACE_LABELS[w.place],
        venue: w.venue,
        withWhom: WITH_LABELS[w.withWhom],
        rating: w.rating ? RATING_LABELS[w.rating] : null,
        kidsReaction: w.kidsReaction ? KIDS_LABELS[w.kidsReaction] : null,
        comment: w.comment,
      })),
    ranking: data.rank.flatMap((id) => {
      const title = titleOf.get(id);
      return title === undefined ? [] : [title];
    }).map((title, i) => ({ rank: i + 1, title })),
  };
  return JSON.stringify(out, null, 2);
}
