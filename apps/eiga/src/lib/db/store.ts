"use client";

import { reportHandledError } from "@note/core/platform/clientErrors";
import { fetchAllRows } from "@note/core/platform/db/fetchAllRows";
import { getSupabaseClient } from "@note/core/platform/supabase/client";
import { normalizeGenres } from "../genres";
import type { Movie, Place, Stage, With, Watch } from "../types";

// 映画・観た記録・ランキングの読み書き(docs/SPEC.md §8)。権限はサーバーの RLS が決める(画面の出し分けだけに頼らない)。
// 家族の映画は読めるだけで、直す・消すは登録した本人だけ(RLS)。ランキングの行は rank_key しか更新できない(列の権限)。

interface MovieRow {
  id: string;
  created_by: string;
  title: string;
  genres: string[];
  release_on: string | null;
  recommend_family: boolean;
  memo: string;
  created_at: string;
}
interface KidRow {
  movie_id: string;
  child_id: string;
  stage: Stage;
}
interface WatchRow {
  id: string;
  movie_id: string;
  watched_on: string;
  place: Place;
  venue: string;
  with_whom: With;
  rating: 1 | 2 | 3 | null;
  kids_reaction: 1 | 2 | 3 | null;
  comment: string;
  created_by: string;
  created_at: string;
}

export interface EigaData {
  movies: Movie[];
  watches: Watch[];
  /** 自分のランキング(先頭が1位)。 */
  rank: string[];
}

export async function loadAll(userId: string): Promise<EigaData> {
  const db = getSupabaseClient();
  // 1回に返る行数の上限を超えても欠けないよう、どれもページに分けて全部読む(#490)。
  const [m, k, w, r] = await Promise.all([
    fetchAllRows(() => db.from("eiga_movies").select("id, created_by, title, genres, release_on, recommend_family, memo, created_at"), {
      order: [{ column: "created_at" }],
    }),
    fetchAllRows(() => db.from("eiga_kid_recommends").select("movie_id, child_id, stage"), { unique: ["movie_id", "child_id"] }),
    fetchAllRows(
      () => db.from("eiga_watches").select("id, movie_id, watched_on, place, venue, with_whom, rating, kids_reaction, comment, created_by, created_at").eq("created_by", userId),
      { order: [{ column: "created_at" }] },
    ),
    fetchAllRows(() => db.from("eiga_rankings").select("movie_id, rank_key").eq("user_id", userId), {
      order: [{ column: "rank_key", ascending: true }],
      unique: "movie_id",
    }),
  ]);
  const kids = new Map<string, Record<string, Stage>>();
  for (const row of k as KidRow[]) kids.set(row.movie_id, { ...(kids.get(row.movie_id) ?? {}), [row.child_id]: row.stage });
  const movies: Movie[] = (m as MovieRow[]).map((row) => ({
    id: row.id,
    createdBy: row.created_by,
    title: row.title,
    genres: normalizeGenres(row.genres),
    releaseOn: row.release_on,
    recommendFamily: row.recommend_family,
    kidRecommends: kids.get(row.id) ?? {},
    memo: row.memo,
    createdAt: row.created_at,
  }));
  const watches: Watch[] = (w as WatchRow[]).map((row) => ({
    id: row.id,
    movieId: row.movie_id,
    watchedOn: row.watched_on,
    place: row.place,
    venue: row.venue,
    withWhom: row.with_whom,
    rating: row.rating,
    kidsReaction: row.kids_reaction,
    comment: row.comment,
    createdBy: row.created_by,
    createdAt: row.created_at,
  }));
  const seen = new Set(movies.map((x) => x.id));
  const rank = r.map((x) => x.movie_id).filter((id) => seen.has(id));
  return { movies, watches, rank };
}

export interface MovieInput {
  title: string;
  genres: string[];
  releaseOn: string | null;
  recommendFamily: boolean;
  kidRecommends: Record<string, Stage>;
  memo: string;
}

export function validateMovie(input: MovieInput): string | null {
  const title = input.title.trim();
  if (!title) return "題名を入力してください";
  if (title.length > 100) return "題名は100文字以内で入力してください";
  if (input.memo.length > 500) return "メモは500文字以内で入力してください";
  return null;
}

const movieValues = (i: MovieInput) => ({
  title: i.title.trim(),
  genres: normalizeGenres(i.genres),
  release_on: i.releaseOn || null,
  recommend_family: i.recommendFamily,
  memo: i.memo,
});

/** 子どもごとのオススメを、いまの状態に合わせる(増やす・変える・外す)。 */
async function syncKidRecommends(movieId: string, want: Record<string, Stage>, have: Record<string, Stage>): Promise<void> {
  const db = getSupabaseClient();
  const toDelete = Object.keys(have).filter((c) => want[c] == null);
  if (toDelete.length) {
    const { error } = await db.from("eiga_kid_recommends").delete().eq("movie_id", movieId).in("child_id", toDelete);
    if (error) throw error;
  }
  const toInsert = Object.entries(want).filter(([c]) => have[c] == null).map(([c, stage]) => ({ movie_id: movieId, child_id: c, stage }));
  if (toInsert.length) {
    const { error } = await db.from("eiga_kid_recommends").insert(toInsert);
    if (error) throw error;
  }
  for (const [c, stage] of Object.entries(want)) {
    if (have[c] != null && have[c] !== stage) {
      const { error } = await db.from("eiga_kid_recommends").update({ stage }).eq("movie_id", movieId).eq("child_id", c);
      if (error) throw error;
    }
  }
}

/** 重なり(同じ id の行がすでにある)の誤り。やり直しで、前の試行の映画が入っていたときに起きる。 */
const isDuplicate = (error: { code?: string } | null) => error?.code === "23505";

/**
 * 観たい映画を足す(映画と、子どもへのオススメの2つの表。docs/MONOREPO.md「複数行の保存」。#487)。
 * - id を渡せば、やり直しても同じ映画になる(前の試行の映画が残っていれば、いまの入力に直し、オススメを入れ直す)。
 * - オススメで失敗したら、足した映画を消して戻す(オススメの無い映画を残さない)。
 */
export async function createMovie(input: MovieInput, movieId?: string): Promise<string> {
  const problem = validateMovie(input);
  if (problem) throw new Error(problem);
  const db = getSupabaseClient();
  const id = movieId ?? crypto.randomUUID();
  const { error } = await db.from("eiga_movies").insert({ id, ...movieValues(input) });
  if (error && !isDuplicate(error)) throw error;
  try {
    if (error) {
      const { data, error: updateError } = await db.from("eiga_movies").update(movieValues(input)).eq("id", id).select("id");
      if (updateError) throw updateError;
      if ((data ?? []).length === 0) throw error;
      const { error: clearError } = await db.from("eiga_kid_recommends").delete().eq("movie_id", id);
      if (clearError) throw clearError;
    }
    await syncKidRecommends(id, input.kidRecommends, {});
  } catch (e) {
    const { error: undoError } = await db.from("eiga_movies").delete().eq("id", id);
    if (undoError) reportHandledError("eiga/movie-undo", undoError);
    throw e;
  }
  return id;
}

export async function updateMovie(id: string, input: MovieInput, before: Record<string, Stage>): Promise<void> {
  const problem = validateMovie(input);
  if (problem) throw new Error(problem);
  const { error } = await getSupabaseClient().from("eiga_movies").update(movieValues(input)).eq("id", id);
  if (error) throw error;
  await syncKidRecommends(id, input.kidRecommends, before);
}

/** 映画を消す。観た記録・順位・子どもへのオススメも一緒に消える(外部キーの cascade)。 */
export async function deleteMovie(id: string): Promise<void> {
  const { error } = await getSupabaseClient().from("eiga_movies").delete().eq("id", id);
  if (error) throw error;
}

export interface WatchInput {
  movieId: string;
  watchedOn: string;
  place: Place;
  venue: string;
  withWhom: With;
  rating: 1 | 2 | 3 | null;
  kidsReaction: 1 | 2 | 3 | null;
  comment: string;
}

export function validateWatch(input: WatchInput, today: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.watchedOn)) return "観た日を入力してください";
  if (input.watchedOn > today) return "観た日に未来の日付は入れられません";
  if (input.venue.length > 50) return "映画館の名前は50文字以内で入力してください";
  if (input.comment.length > 500) return "ひとことは500文字以内で入力してください";
  return null;
}

export async function addWatch(input: WatchInput, today: string): Promise<void> {
  const problem = validateWatch(input, today);
  if (problem) throw new Error(problem);
  const { error } = await getSupabaseClient().from("eiga_watches").insert({
    movie_id: input.movieId,
    watched_on: input.watchedOn,
    place: input.place,
    venue: input.place === "theater" ? input.venue.trim() : "",
    with_whom: input.withWhom,
    rating: input.rating,
    kids_reaction: input.withWhom === "family" ? input.kidsReaction : null,
    comment: input.comment.trim(),
  });
  if (error) throw error;
}

export async function deleteWatch(id: string): Promise<void> {
  const { error } = await getSupabaseClient().from("eiga_watches").delete().eq("id", id);
  if (error) throw error;
}

// ---- ランキング(rank_key の小さい順が上位) ----

/** 並びの index 番目に入れるときの rank_key(前後の真ん中。端は ±1)。 */
export function rankKeyAt(keys: readonly number[], index: number): number {
  if (keys.length === 0) return 1;
  if (index <= 0) return (keys[0] as number) - 1;
  if (index >= keys.length) return (keys[keys.length - 1] as number) + 1;
  return ((keys[index - 1] as number) + (keys[index] as number)) / 2;
}

async function rankKeys(userId: string): Promise<Array<{ movie_id: string; rank_key: number }>> {
  const { data, error } = await getSupabaseClient().from("eiga_rankings").select("movie_id, rank_key").eq("user_id", userId).order("rank_key", { ascending: true });
  if (error) throw error;
  return (data ?? []) as Array<{ movie_id: string; rank_key: number }>;
}

/** 映画を、いまの並び(movieId を除いたもの)の index 番目に入れる(すでに入っていれば動かす)。 */
export async function placeInRanking(userId: string, movieId: string, index: number): Promise<void> {
  const rows = (await rankKeys(userId)).filter((r) => r.movie_id !== movieId);
  const key = rankKeyAt(rows.map((r) => r.rank_key), index);
  const db = getSupabaseClient();
  const { data, error } = await db.from("eiga_rankings").update({ rank_key: key }).eq("user_id", userId).eq("movie_id", movieId).select("movie_id");
  if (error) throw error;
  if ((data ?? []).length > 0) return;
  const { error: insertError } = await db.from("eiga_rankings").insert({ user_id: userId, movie_id: movieId, rank_key: key });
  if (insertError) throw insertError;
}

export async function removeFromRanking(userId: string, movieId: string): Promise<void> {
  const { error } = await getSupabaseClient().from("eiga_rankings").delete().eq("user_id", userId).eq("movie_id", movieId);
  if (error) throw error;
}

/** 家族グループに入っているか(入っていなければ「家族にもオススメ」を出さない。docs/SPEC.md §2)。 */
export async function isInGroup(userId: string): Promise<boolean> {
  const { data, error } = await getSupabaseClient().from("group_members").select("group_id").eq("user_id", userId).limit(1);
  if (error) throw error;
  return (data ?? []).length > 0;
}
