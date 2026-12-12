import type { Place } from "./types";

/** 書き出しの中身(人が読める形)。自分が登録した場所と、自分が付けた記録だけ(家族のものは含めない)。 */
export function exportText(places: Place[], me: string, now: Date = new Date()): string {
  const mine = places
    .filter((p) => p.createdBy === me)
    .map((p) => ({
      name: p.name,
      country: p.country,
      pref: p.pref,
      city: p.city,
      wanted: p.wanted,
      wantNote: p.wantNote,
      shared: p.shared,
      visits: p.visits
        .filter((v) => v.createdBy === me)
        .map((v) => ({ visitedOn: v.visitedOn, withWhom: v.withWhom, memo: v.memo, rating: v.ratings[me] ?? null, photos: v.photoPaths.length })),
    }));
  return JSON.stringify({ app: "たびノート", exportedAt: now.toISOString(), places: mine }, null, 2);
}
