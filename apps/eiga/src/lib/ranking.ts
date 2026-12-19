// 自分だけのランキング(docs/SPEC.md §5.2・§6)。順位は「すべての期間」で1本の並び(movieId の配列、先頭が1位)。
import { PLACE_LABELS, WITH_LABELS, type Movie, type Place, type With, type Watch } from "./types";

export interface RankFilter {
  year: number | "all";
  genre: string;
  place: Place | "all";
  with: With | "all";
}
export const NO_FILTER: RankFilter = { year: "all", genre: "all", place: "all", with: "all" };
export const isUnfiltered = (f: RankFilter): boolean => f.year === "all" && f.genre === "all" && f.place === "all" && f.with === "all";

/** 絞り込みの要約(「2026年・アニメ・映画館」。選んだ条件だけを並べる。何も絞っていなければ空。#613)。 */
export function filterSummary(f: RankFilter): string {
  const parts: string[] = [];
  if (f.year !== "all") parts.push(`${f.year}年`);
  if (f.genre !== "all") parts.push(f.genre);
  if (f.place !== "all") parts.push(PLACE_LABELS[f.place]);
  if (f.with !== "all") parts.push(WITH_LABELS[f.with]);
  return parts.join("・");
}

/** 二分探索で順位を決める途中の状態。lo〜hi の間に入る(hi は含まない)。 */
export interface InsertState {
  list: readonly string[];
  lo: number;
  hi: number;
}
export const startInsert = (list: readonly string[]): InsertState => ({ list, lo: 0, hi: list.length });
export const isDone = (s: InsertState): boolean => s.lo >= s.hi;
/** 次に比べる映画の位置(いまの並びの真ん中)。 */
export const midIndex = (s: InsertState): number => Math.floor((s.lo + s.hi) / 2);
/** あと何問くらい。 */
export const questionsLeft = (s: InsertState): number => (isDone(s) ? 0 : Math.ceil(Math.log2(s.hi - s.lo + 1)));
/** 「今回観た映画のほうがよかった」なら、真ん中より上に絞る。そうでなければ下。 */
export function answer(s: InsertState, newIsBetter: boolean): InsertState {
  const mid = midIndex(s);
  return newIsBetter ? { ...s, hi: mid } : { ...s, lo: mid + 1 };
}
/** 決まった位置に差し込む(0 始まりの位置。1位なら 0)。 */
export function insertAt(list: readonly string[], movieId: string, index: number): string[] {
  const rest = list.filter((id) => id !== movieId);
  return [...rest.slice(0, index), movieId, ...rest.slice(index)];
}

/**
 * 絞り込んだランキング = 全期間の順から、条件に合う映画だけを同じ順で取り出したもの。
 * いつ・どこで・誰と は観た記録で判定(合う記録が1つでもあれば出す)。ジャンルは映画で判定。
 */
export function filterRanking(
  order: readonly string[],
  moviesById: ReadonlyMap<string, Movie>,
  watches: readonly Watch[],
  f: RankFilter,
): { ranked: string[]; unranked: string[] } {
  const hit = (id: string): boolean => {
    const m = moviesById.get(id);
    if (!m) return false;
    if (f.genre !== "all" && !m.genres.includes(f.genre)) return false;
    return watches.some(
      (w) =>
        w.movieId === id &&
        (f.year === "all" || Number(w.watchedOn.slice(0, 4)) === f.year) &&
        (f.place === "all" || w.place === f.place) &&
        (f.with === "all" || w.withWhom === f.with),
    );
  };
  const inOrder = new Set(order);
  const ranked = order.filter(hit);
  const unranked = [...new Set(watches.map((w) => w.movieId))].filter((id) => !inOrder.has(id) && hit(id));
  return { ranked, unranked };
}

/** ▲▼で1つずつ動かす(絞り込んでいないときだけ使う)。端なら何もしない。 */
export function move(order: readonly string[], id: string, delta: -1 | 1): string[] {
  const i = order.indexOf(id);
  const j = i + delta;
  if (i < 0 || j < 0 || j >= order.length) return [...order];
  const next = [...order];
  [next[i], next[j]] = [next[j] as string, next[i] as string];
  return next;
}

/** 映画を消したとき・記録をすべて消したときは、ランキングからも外す(観た記録が無い映画は順位を持たない)。 */
export function pruneRanking(order: readonly string[], watches: readonly Watch[], movieIds: ReadonlySet<string>): string[] {
  const seen = new Set(watches.map((w) => w.movieId));
  return order.filter((id) => movieIds.has(id) && seen.has(id));
}
