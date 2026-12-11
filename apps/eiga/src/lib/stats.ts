// 年の本数・通し番号(docs/SPEC.md §6)。
import type { Watch } from "./types";

/** 通し番号 = 自分の記録を、観た日・作った順に並べた番号(1から)。 */
export function numberWatches(watches: readonly Watch[]): Array<Watch & { no: number }> {
  return [...watches]
    .sort((a, b) => a.watchedOn.localeCompare(b.watchedOn) || a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id))
    .map((w, i) => ({ ...w, no: i + 1 }));
}

/** その年の観た記録の数と、映画館・家の内訳。 */
export function yearCount(watches: readonly Watch[], year: number): { total: number; theater: number; home: number } {
  const inYear = watches.filter((w) => Number(w.watchedOn.slice(0, 4)) === year);
  const theater = inYear.filter((w) => w.place === "theater").length;
  return { total: inYear.length, theater, home: inYear.length - theater };
}

/** 記録がある年(新しい順)。今年は記録がなくても含める。 */
export function watchYears(watches: readonly Watch[], thisYear: number): number[] {
  return [...new Set([...watches.map((w) => Number(w.watchedOn.slice(0, 4))), thisYear])].sort((a, b) => b - a);
}
