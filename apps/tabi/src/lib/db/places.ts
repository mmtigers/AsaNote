"use client";

import { reportHandledError } from "@note/core/platform/clientErrors";
import { fetchAllRows } from "@note/core/platform/db/fetchAllRows";
import { getSupabaseClient } from "@note/core/platform/supabase/client";
import { PHOTO_BUCKET, SIGNED_URL_TTL_SECONDS } from "@/lib/photoPath";
import type { Place, Rating, Visit, WithWhom } from "@/lib/types";

// 場所・行った日の記録・評価・写真の読み書き(docs/SPEC.md §4・§8)。見られる・直せる範囲はサーバー(RLS)が決める。

export interface PlaceRow {
  id: string;
  created_by: string;
  name: string;
  country: string;
  pref: string | null;
  city: string | null;
  city_code: string | null;
  g_place_id: string | null;
  wanted: boolean;
  want_note: string | null;
  shared: boolean;
  created_at: string;
}
export interface VisitRow {
  id: string;
  place_id: string;
  created_by: string;
  visited_on: string;
  with_whom: string[];
  memo: string | null;
}
export interface RatingRow {
  visit_id: string;
  user_id: string;
  rating: number;
}
export interface VisitChildRow {
  visit_id: string;
  child_id: string;
}
export interface PhotoRow {
  visit_id: string;
  path: string;
  position: number;
}

const PLACE_COLUMNS = "id, created_by, name, country, pref, city, city_code, g_place_id, wanted, want_note, shared, created_at";
const VISIT_COLUMNS = "id, place_id, created_by, visited_on, with_whom, memo";

type TableName = "tabi_places" | "tabi_visits" | "tabi_ratings" | "tabi_visit_children" | "tabi_visit_photos";

// Supabase は1回に返す行数に上限(既定 1000)があるので、ページに分けて全部読む。
// 並び順の最後に一意な列(主キー)を入れる(入れないと、ページの境目で行が重なったり抜けたりする。#490)。
async function readAll<T>(table: TableName, columns: string, order: string, unique: string | string[] = "id"): Promise<T[]> {
  const supabase = getSupabaseClient();
  const rows = await fetchAllRows(() => supabase.from(table).select(columns), { order: [{ column: order, ascending: false }], unique });
  return rows as unknown as T[];
}

/** 行の集まりを、場所ごとに記録をぶら下げた形にする(純粋関数)。 */
export function assemblePlaces(
  places: PlaceRow[],
  visits: VisitRow[],
  ratings: RatingRow[],
  children: VisitChildRow[],
  photos: PhotoRow[],
): Place[] {
  const ratingsByVisit = new Map<string, Record<string, Rating>>();
  for (const r of ratings) ratingsByVisit.set(r.visit_id, { ...(ratingsByVisit.get(r.visit_id) ?? {}), [r.user_id]: r.rating as Rating });
  const childrenByVisit = new Map<string, string[]>();
  for (const c of children) childrenByVisit.set(c.visit_id, [...(childrenByVisit.get(c.visit_id) ?? []), c.child_id]);
  const photosByVisit = new Map<string, PhotoRow[]>();
  for (const p of photos) photosByVisit.set(p.visit_id, [...(photosByVisit.get(p.visit_id) ?? []), p]);
  const visitsByPlace = new Map<string, Visit[]>();
  for (const v of visits) {
    const visit: Visit = {
      id: v.id,
      placeId: v.place_id,
      createdBy: v.created_by,
      visitedOn: v.visited_on,
      withWhom: v.with_whom as WithWhom[],
      childIds: childrenByVisit.get(v.id) ?? [],
      memo: v.memo,
      ratings: ratingsByVisit.get(v.id) ?? {},
      photoPaths: (photosByVisit.get(v.id) ?? []).sort((a, b) => a.position - b.position).map((p) => p.path),
    };
    visitsByPlace.set(v.place_id, [...(visitsByPlace.get(v.place_id) ?? []), visit]);
  }
  return places.map((p) => ({
    id: p.id,
    createdBy: p.created_by,
    name: p.name,
    country: p.country,
    pref: p.pref,
    city: p.city,
    cityCode: p.city_code,
    gPlaceId: p.g_place_id,
    wanted: p.wanted,
    wantNote: p.want_note,
    shared: p.shared,
    createdAt: p.created_at,
    visits: (visitsByPlace.get(p.id) ?? []).sort((a, b) => (a.visitedOn < b.visitedOn ? 1 : a.visitedOn > b.visitedOn ? -1 : 0)),
  }));
}

/** 見える(自分の、または家族が共有した)場所と、その記録・評価・子ども・写真を全部読む。 */
export async function listPlaces(): Promise<Place[]> {
  const [places, visits, ratings, children, photos] = await Promise.all([
    readAll<PlaceRow>("tabi_places", PLACE_COLUMNS, "created_at"),
    readAll<VisitRow>("tabi_visits", VISIT_COLUMNS, "visited_on"),
    readAll<RatingRow>("tabi_ratings", "visit_id, user_id, rating", "created_at", ["visit_id", "user_id"]),
    readAll<VisitChildRow>("tabi_visit_children", "visit_id, child_id", "visit_id", ["visit_id", "child_id"]),
    readAll<PhotoRow>("tabi_visit_photos", "visit_id, path, position", "created_at"),
  ]);
  return assemblePlaces(places, visits, ratings, children, photos);
}

/** 家族の呼び名(tabi_user_settings は同じ家族のメンバーに読める)。 */
export async function listDisplayNames(): Promise<Map<string, string>> {
  const { data, error } = await getSupabaseClient().from("tabi_user_settings").select("user_id, display_name");
  if (error) throw error;
  const names = new Map<string, string>();
  for (const row of (data ?? []) as { user_id: string; display_name: string | null }[]) {
    if (row.display_name) names.set(row.user_id, row.display_name);
  }
  return names;
}

export interface NewPlace {
  id?: string;
  name: string;
  country: string;
  pref: string | null;
  city: string | null;
  cityCode?: string | null;
  gPlaceId?: string | null;
  wanted?: boolean;
  wantNote?: string | null;
  shared: boolean;
}

/** 重なり(同じ id の行がすでにある)の誤り。やり直しで、前の試行の行が入っていたときに起きる。 */
const isDuplicate = (error: { code?: string } | null) => error?.code === "23505";

function placeValues(input: NewPlace) {
  return {
    name: input.name.trim(),
    country: input.country,
    pref: input.country === "JP" ? input.pref : null,
    city: input.city,
    city_code: input.cityCode ?? null,
    g_place_id: input.gPlaceId ?? null,
    wanted: input.wanted ?? false,
    want_note: input.wanted ? input.wantNote?.trim() || null : null,
    // 行きたい場所は、いつも家族に見せる(DB の制約)。
    shared: input.wanted ? true : input.shared,
  };
}

/**
 * 場所を足す。id を渡せば、やり直しても同じ行になる(前の試行で入っていれば、いまの入力に直す。#487)。
 */
export async function createPlace(input: NewPlace): Promise<string> {
  const supabase = getSupabaseClient();
  const id = input.id ?? crypto.randomUUID();
  const values = placeValues(input);
  const { error } = await supabase.from("tabi_places").insert({ id, ...values });
  if (!error) return id;
  if (!isDuplicate(error)) throw error;
  const { data, error: updateError } = await supabase.from("tabi_places").update(values).eq("id", id).select("id");
  if (updateError) throw updateError;
  if ((data ?? []).length === 0) throw error;
  return id;
}

export interface NewVisit {
  id?: string;
  placeId: string;
  visitedOn: string;
  withWhom: WithWhom[];
  childIds: string[];
  memo: string;
  rating: Rating;
}

/**
 * 行った日の記録を足す(記録・一緒に行った子ども・自分の評価の3つの表)。
 * id を渡せば、やり直しても同じ記録になる。途中で失敗したら記録を消して戻す(子ども・評価は連鎖で消える。#487)。
 */
export async function createVisit(input: NewVisit): Promise<string> {
  const supabase = getSupabaseClient();
  const id = input.id ?? crypto.randomUUID();
  const values = { visited_on: input.visitedOn, with_whom: input.withWhom, memo: input.memo.trim() || null };
  const insertVisit = () => supabase.from("tabi_visits").insert({ id, place_id: input.placeId, ...values });
  let { error } = await insertVisit();
  // 前の試行の記録が残っていた(やり直し)。同じ場所なら、いまの入力に直して続ける。
  let retried = false;
  if (isDuplicate(error)) {
    retried = true;
    const { data, error: updateError } = await supabase.from("tabi_visits").update(values).eq("id", id).eq("place_id", input.placeId).select("id");
    if (updateError) throw updateError;
    if ((data ?? []).length > 0) error = null;
    else {
      // 別の場所の記録として残っていた(入力で場所を選び直した)。消して入れ直す。
      await deleteVisit(id);
      ({ error } = await insertVisit());
    }
  }
  if (error) throw error;
  try {
    if (retried) {
      const { error: clearError } = await supabase.from("tabi_visit_children").delete().eq("visit_id", id);
      if (clearError) throw clearError;
    }
    if (input.childIds.length > 0) {
      const { error: e2 } = await supabase.from("tabi_visit_children").insert(input.childIds.map((child_id) => ({ visit_id: id, child_id })));
      if (e2) throw e2;
    }
    await setMyRating(id, input.rating);
  } catch (e) {
    await deleteVisit(id).catch((undoError) => reportHandledError("tabi/visit-undo", undoError));
    throw e;
  }
  return id;
}

/**
 * 行った場所を記録する。新しい場所なら場所も足す(newPlace)。
 * 場所を足したあとに記録で失敗したら、足した場所も消して戻す(記録の無い場所を残さない。#487)。
 * id は呼ぶ側が入力の画面ごとに決めておく(やり直しで同じ行になる)。
 */
export async function recordVisit(newPlace: (NewPlace & { id: string }) | null, visit: NewVisit & { id: string }): Promise<{ placeId: string; visitId: string }> {
  const placeId = newPlace ? await createPlace(newPlace) : visit.placeId;
  try {
    const visitId = await createVisit({ ...visit, placeId });
    return { placeId, visitId };
  } catch (e) {
    if (newPlace) await deletePlace(placeId).catch((undoError) => reportHandledError("tabi/place-undo", undoError));
    throw e;
  }
}

/** 行きたい → 行った(1つのDB関数。家族の誰でも呼べる)。記録の id を返す。 */
export async function markVisited(input: Omit<NewVisit, "placeId" | "id"> & { placeId: string }): Promise<string> {
  const { data, error } = await getSupabaseClient().rpc("tabi_mark_visited", {
    p_place: input.placeId,
    p_visited_on: input.visitedOn,
    p_with_whom: input.withWhom,
    p_memo: input.memo.trim() || undefined,
    p_child_ids: input.childIds,
    p_rating: input.rating,
  });
  if (error) throw error;
  return data as string;
}

/** 自分の評価を付ける・直す。 */
export async function setMyRating(visitId: string, rating: Rating): Promise<void> {
  const supabase = getSupabaseClient();
  const { data: updated, error } = await supabase.from("tabi_ratings").update({ rating }).eq("visit_id", visitId).select("visit_id");
  if (error) throw error;
  if ((updated ?? []).length > 0) return;
  const { error: e2 } = await supabase.from("tabi_ratings").insert({ visit_id: visitId, rating });
  if (e2) throw e2;
}

export async function addPhotoRow(input: { id: string; visitId: string; path: string; position: number }): Promise<void> {
  const { error } = await getSupabaseClient()
    .from("tabi_visit_photos")
    .insert({ id: input.id, visit_id: input.visitId, path: input.path, position: input.position });
  if (error) throw error;
}

/** 家族への共有の切り替え(自分の場所だけ。RLS が守る)。 */
export async function setPlaceShared(placeId: string, shared: boolean): Promise<void> {
  const { error } = await getSupabaseClient().from("tabi_places").update({ shared }).eq("id", placeId);
  if (error) throw error;
}

/** 場所の名前・都道府県・市区町村・行きたい理由を直す(自分の場所だけ)。 */
export async function updatePlace(
  placeId: string,
  input: { name: string; country: string; pref: string | null; city: string | null; wantNote?: string | null },
): Promise<void> {
  const { error } = await getSupabaseClient()
    .from("tabi_places")
    .update({
      name: input.name.trim(),
      country: input.country,
      pref: input.country === "JP" ? input.pref : null,
      city: input.city,
      ...(input.wantNote !== undefined ? { want_note: input.wantNote?.trim() || null } : {}),
    })
    .eq("id", placeId);
  if (error) throw error;
}

/**
 * 場所を消す(記録・評価・写真の行も一緒に消える)。行を先に消し、消せたときだけ写真(photoPaths。自分のフォルダのもの)を消す(#492)。
 * 行を消せなかったら(失敗・消す権限が無い)、写真は残す(写真の欠けた記録を作らない)。
 */
export async function deletePlace(placeId: string, photoPaths: readonly string[] = []): Promise<void> {
  const { data, error } = await getSupabaseClient().from("tabi_places").delete().eq("id", placeId).select("id");
  if (error) throw error;
  if ((data ?? []).length > 0) await removePhotos(photoPaths);
}

/** 記録を1件消す。行を先に消し、消せたときだけ写真を消す(#492)。 */
export async function deleteVisit(visitId: string, photoPaths: readonly string[] = []): Promise<void> {
  const { data, error } = await getSupabaseClient().from("tabi_visits").delete().eq("id", visitId).select("id");
  if (error) throw error;
  if ((data ?? []).length > 0) await removePhotos(photoPaths);
}

// ---- 写真(非公開のバケット tabi-photos) ----

export async function uploadPhoto(path: string, jpeg: Blob): Promise<void> {
  const { error } = await getSupabaseClient().storage.from(PHOTO_BUCKET).upload(path, jpeg, { contentType: "image/jpeg", upsert: false });
  if (error) throw error;
}

/**
 * 写真を消す。失敗しても呼んだ側は続ける(記録の削除は済んでいる)が、失敗は報告する(#492)。
 * supabase-js は失敗を例外ではなく `{ error }` で返すので、それを確かめる。消せるのは自分のフォルダの写真だけ(Storage の権限)。
 */
export async function removePhotos(paths: readonly string[]): Promise<void> {
  if (paths.length === 0) return;
  try {
    const { error } = await getSupabaseClient().storage.from(PHOTO_BUCKET).remove([...paths]);
    if (error) reportHandledError("tabi/remove-photos", error, { count: paths.length });
  } catch (e) {
    reportHandledError("tabi/remove-photos", e, { count: paths.length });
  }
}

/** 表示用の URL(期限つき)。読めなかった写真は含まない。 */
export async function signedPhotoUrls(paths: readonly string[]): Promise<Map<string, string>> {
  const urls = new Map<string, string>();
  if (paths.length === 0) return urls;
  const { data, error } = await getSupabaseClient().storage.from(PHOTO_BUCKET).createSignedUrls([...paths], SIGNED_URL_TTL_SECONDS);
  if (error) throw error;
  for (const item of data) if (item.path && item.signedUrl && !item.error) urls.set(item.path, item.signedUrl);
  return urls;
}
