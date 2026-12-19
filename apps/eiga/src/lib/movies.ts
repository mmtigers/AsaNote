// 観たい・観た・公開中・誰と観るの候補・今日なに観た?の一覧(docs/SPEC.md §6)。画面から切り離した計算だけを置く。
import { diffInDays } from "@note/core/platform/date";
import { nowStage } from "./age";
import { STAGES, type Child, type Movie, type Place, type Stage, type Watch } from "./types";

export type WithFilter = "me" | "couple" | "family";
export type Release = "now" | "soon" | null;

export const stageIndex = (s: Stage): number => STAGES.indexOf(s);

/** 観た = 記録が1つ以上ある映画。観たい = 記録が無い映画(状態は保存せず、記録の有無で決める)。 */
export function watchedIds(watches: readonly Watch[]): Set<string> {
  return new Set(watches.map((w) => w.movieId));
}
export function wants(movies: readonly Movie[], watches: readonly Watch[]): Movie[] {
  const seen = watchedIds(watches);
  return movies.filter((m) => !seen.has(m.id));
}

/** 公開日から見た状態。公開中 = 公開日が今日以前で60日以内。もうすぐ公開 = 今日の翌日から30日以内。 */
export function releaseState(m: Pick<Movie, "releaseOn">, today: string): Release {
  if (!m.releaseOn) return null;
  if (m.releaseOn <= today) return diffInDays(m.releaseOn, today) <= 60 ? "now" : null;
  return diffInDays(today, m.releaseOn) <= 30 ? "soon" : null;
}

/** 観た記録の「どこで」の最初の選択(#606)。公開中の映画なら映画館、ほか(公開日なし・公開から日がたった・新しく足す映画)は家。 */
export const defaultPlace = (m: Pick<Movie, "releaseOn"> | null | undefined, today: string): Place => (m && releaseState(m, today) === "now" ? "theater" : "home");

/** 公開から何日目か(公開日が1日目)。 */
export const releaseDay = (m: Pick<Movie, "releaseOn">, today: string): number => (m.releaseOn ? diffInDays(m.releaseOn, today) + 1 : 0);

/** 家族に見える = 家族にオススメ、または子どもへのオススメが1つ以上。 */
export const isShared = (m: Pick<Movie, "recommendFamily" | "kidRecommends">): boolean =>
  m.recommendFamily || Object.keys(m.kidRecommends).length > 0;

/** その子にいま観せてよい = オススメがあり、オススメの時期 ≦ その子のいまの時期。 */
export function kidOk(m: Pick<Movie, "kidRecommends">, child: Child, today: string): boolean {
  const rec = m.kidRecommends[child.id];
  return rec != null && stageIndex(rec) <= stageIndex(nowStage(child.birthDate, today));
}

/**
 * 観たいタブの候補。自分で=観たいすべて / 夫婦で=家族にオススメ / 家族で=子ども全員にオススメで、どの子もいまの時期に合うもの。
 * ジャンルを選んだときは、さらにそのジャンルが付いているものだけ。並びは 公開中 → もうすぐ公開 → ほかは新しい順。
 */
export function wantCandidates(
  movies: readonly Movie[],
  watches: readonly Watch[],
  opts: { with: WithFilter; genre: string; children: readonly Child[]; today: string },
): Movie[] {
  const base = wants(movies, watches).filter((m) => {
    if (opts.with === "couple") return m.recommendFamily;
    if (opts.with === "family") return opts.children.every((k) => kidOk(m, k, opts.today));
    return true;
  });
  const byGenre = opts.genre === "all" ? base : base.filter((m) => m.genres.includes(opts.genre));
  const order = (m: Movie) => (releaseState(m, opts.today) === "now" ? 0 : releaseState(m, opts.today) === "soon" ? 1 : 2);
  return [...byGenre].sort((a, b) => order(a) - order(b) || b.createdAt.localeCompare(a.createdAt));
}

/**
 * 題名を比べるための形にそろえる(#609)。全角・半角(NFKC)、大文字・小文字、空白の違いを無視する。
 * ひらがな・カタカナの違いはそろえない(別の題名を同じ映画とみなさないため)。
 */
export const normalizeTitle = (title: string): string => title.normalize("NFKC").toLowerCase().replace(/\s+/g, "");

/**
 * 観たいタブの「誰と」が、黙って0件・全件になる理由(#608)。理由が無ければ null。
 * - couple-no-group: 「夫婦で」なのに家族グループに入っていない(「家族にもオススメ」を付けられないので、いつも0件)
 * - couple-none: 「夫婦で」で、家族にオススメした観たい映画がまだ無い
 * - family-no-kids: 「家族で」なのにお子さまが登録されていない(条件が空になり、すべての観たい映画が出る)
 */
export type WantWithHint = "couple-no-group" | "couple-none" | "family-no-kids";
export function wantWithHint(
  movies: readonly Movie[],
  watches: readonly Watch[],
  opts: { with: WithFilter; inGroup: boolean; childCount: number },
): WantWithHint | null {
  if (opts.with === "couple") {
    if (!opts.inGroup) return "couple-no-group";
    return wants(movies, watches).some((m) => m.recommendFamily) ? null : "couple-none";
  }
  if (opts.with === "family" && opts.childCount === 0) return "family-no-kids";
  return null;
}

export interface PickRow {
  movie: Movie;
  kind: "want" | "watched";
  /** kind が watched のときの、最後に観た日。 */
  lastWatched?: string;
  showing?: boolean;
}

/**
 * 今日なに観た?の一覧。入力なしなら観たいすべて。入力ありなら、題名に入力した文字を含む映画を
 * ①観たい(公開中が先、ほかは新しい順)②観た(最後に観た日が新しい順)の順に並べる。
 * (自分に見える映画だけを渡すこと。見えるかどうかはサーバーの RLS が決める)
 */
export function pickRows(movies: readonly Movie[], watches: readonly Watch[], query: string, today: string): PickRow[] {
  const q = normalizeTitle(query);
  const hit = (m: Movie) => !q || normalizeTitle(m.title).includes(q);
  const wantRows: PickRow[] = wants(movies, watches)
    .filter(hit)
    .map((movie) => ({ movie, kind: "want" as const, showing: releaseState(movie, today) === "now" }))
    .sort((a, b) => Number(b.showing) - Number(a.showing) || b.movie.createdAt.localeCompare(a.movie.createdAt));
  if (!q) return wantRows;
  const last = new Map<string, string>();
  for (const w of watches) if ((last.get(w.movieId) ?? "") < w.watchedOn) last.set(w.movieId, w.watchedOn);
  const watchedRows: PickRow[] = movies
    .filter((m) => last.has(m.id) && hit(m))
    .map((movie) => ({ movie, kind: "watched" as const, lastWatched: last.get(movie.id) }))
    .sort((a, b) => (b.lastWatched ?? "").localeCompare(a.lastWatched ?? ""));
  return [...wantRows, ...watchedRows];
}

/** 入力した題名と同じ映画(表記ゆれは無視)が無いときだけ「はじめての映画として記録」を出す。 */
export const canCreateFromQuery = (movies: readonly Movie[], query: string): boolean => {
  const q = normalizeTitle(query);
  return q !== "" && !movies.some((m) => normalizeTitle(m.title) === q);
};
