"use client";

import { fetchAllRows } from "@note/core/platform/db/fetchAllRows";
import { reportHandledError } from "@note/core/platform/clientErrors";
import { getSupabaseClient } from "@note/core/platform/supabase/client";
import { PHOTO_BUCKET, SIGNED_URL_TTL_SECONDS } from "@/lib/photoPath";
import { JAPAN } from "@/lib/origins";
import type { Cups, Kind, Rating, Scene, Step, WineColor } from "@/lib/kinds";
import type { Drink, Origin, Tasting } from "@/lib/types";

// お酒と記録の読み書き(docs/SPEC.md §4・§8)。見られる・直せる範囲はサーバー(RLS)が決める。

export interface DrinkRow {
  id: string;
  created_by: string;
  kind: string;
  name: string;
  wine_color: string | null;
  origin_country: string | null;
  origin_pref: string | null;
  origin_region: string | null;
  shared: boolean;
  created_at: string;
}

export interface TastingRow {
  id: string;
  drink_id: string;
  created_by: string;
  tasted_on: string;
  rating: number;
  body: number;
  axis: number;
  cups: number;
  scene: string;
  memo: string | null;
  photo_path: string | null;
  created_at: string;
}

const DRINK_COLUMNS = "id, created_by, kind, name, wine_color, origin_country, origin_pref, origin_region, shared, created_at";
const TASTING_COLUMNS = "id, drink_id, created_by, tasted_on, rating, body, axis, cups, scene, memo, photo_path, created_at";

export function toDrink(row: DrinkRow): Drink {
  return {
    id: row.id,
    kind: row.kind as Kind,
    name: row.name,
    wineColor: row.wine_color as WineColor | null,
    origin: { country: row.origin_country, pref: row.origin_pref, region: row.origin_region },
    shared: row.shared,
    createdBy: row.created_by,
    createdAt: row.created_at,
  };
}

export function toTasting(row: TastingRow): Tasting {
  return {
    id: row.id,
    drinkId: row.drink_id,
    createdBy: row.created_by,
    tastedOn: row.tasted_on,
    rating: row.rating as Rating,
    body: row.body as Step,
    axis: row.axis as Step,
    cups: row.cups as Cups,
    scene: row.scene as Scene,
    memo: row.memo,
    photoPath: row.photo_path,
    createdAt: row.created_at,
  };
}

// Supabase は1回に返す行数に上限(既定 1000)があるので、ページに分けて全部読む(並び順の最後に id。#490)。
async function readAll<T>(table: "osake_drinks" | "osake_tastings", columns: string, order: string): Promise<T[]> {
  const supabase = getSupabaseClient();
  const rows = await fetchAllRows(() => supabase.from(table).select(columns), { order: [{ column: order, ascending: false }] });
  return rows as unknown as T[];
}

/** 見える(自分の、または家族が共有した)お酒。 */
export async function listDrinks(): Promise<Drink[]> {
  return (await readAll<DrinkRow>("osake_drinks", DRINK_COLUMNS, "created_at")).map(toDrink);
}

/** 見えるお酒についての、見える記録(自分と家族の分)。 */
export async function listTastings(): Promise<Tasting[]> {
  return (await readAll<TastingRow>("osake_tastings", TASTING_COLUMNS, "tasted_on")).map(toTasting);
}

/** 家族の呼び名(osake_user_settings は同じ家族のメンバーに読める)。 */
export async function listDisplayNames(): Promise<Map<string, string>> {
  const { data, error } = await getSupabaseClient().from("osake_user_settings").select("user_id, display_name");
  if (error) throw error;
  const names = new Map<string, string>();
  for (const row of (data ?? []) as { user_id: string; display_name: string | null }[]) {
    if (row.display_name) names.set(row.user_id, row.display_name);
  }
  return names;
}

/** 重なり(同じ id の行がすでにある)の誤り。やり直しで、前の試行の行が入っていたときに起きる(#733)。 */
const isDuplicate = (error: { code?: string } | null) => error?.code === "23505";

export interface NewDrink {
  kind: Kind;
  name: string;
  wineColor: WineColor | null;
  origin: Origin;
  shared: boolean;
}

/** お酒を登録する。id は入力の画面ごとに決めておく(やり直しても同じ行になる。前の試行で入っていれば、いまの入力に直す。#733)。 */
export async function createDrink(id: string, input: NewDrink): Promise<Drink> {
  const supabase = getSupabaseClient();
  const values = {
    kind: input.kind,
    name: input.name.trim(),
    wine_color: input.kind === "wine" ? input.wineColor : null,
    origin_country: input.origin.country,
    origin_pref: input.origin.pref,
    origin_region: input.origin.region,
    shared: input.shared,
  };
  let { data, error } = await supabase.from("osake_drinks").insert({ id, ...values }).select(DRINK_COLUMNS).single();
  if (isDuplicate(error)) ({ data, error } = await supabase.from("osake_drinks").update(values).eq("id", id).select(DRINK_COLUMNS).single());
  if (error) throw error;
  return toDrink(data as unknown as DrinkRow);
}

export interface NewTasting {
  /** 入力の画面ごとに決めた記録の id(写真の置き場所にも使う)。やり直しても同じ行になる(#733)。 */
  id: string;
  photoPath?: string | null;
  drinkId: string;
  tastedOn: string;
  rating: Rating;
  body: Step;
  axis: Step;
  cups: Cups;
  scene: Scene;
  memo: string;
}

/** 記録を足す。同じ id の記録がすでにあれば(応答だけが失われたあとのやり直し)、いまの入力に直す(#733)。 */
export async function createTasting(input: NewTasting): Promise<Tasting> {
  const supabase = getSupabaseClient();
  const values = {
    photo_path: input.photoPath ?? null,
    tasted_on: input.tastedOn,
    rating: input.rating,
    body: input.body,
    axis: input.axis,
    cups: input.cups,
    scene: input.scene,
    memo: input.memo.trim() || null,
  };
  const insert = () => supabase.from("osake_tastings").insert({ id: input.id, drink_id: input.drinkId, ...values }).select(TASTING_COLUMNS).single();
  let { data, error } = await insert();
  if (isDuplicate(error)) {
    ({ data, error } = await supabase
      .from("osake_tastings")
      .update(values)
      .eq("id", input.id)
      .eq("drink_id", input.drinkId)
      .select(TASTING_COLUMNS)
      .maybeSingle());
    if (!error && !data) {
      // 別のお酒の記録として入っていた(やり直しの前に、お酒を選び直した)。どのお酒の記録かは書き換えられないので、消して入れ直す。
      await deleteTasting(input.id);
      ({ data, error } = await insert());
    }
  }
  if (error) throw error;
  return toTasting(data as unknown as TastingRow);
}

/** その id の記録がサーバーにあるか。 */
export async function tastingExists(tastingId: string): Promise<boolean> {
  const { data, error } = await getSupabaseClient().from("osake_tastings").select("id").eq("id", tastingId).maybeSingle();
  if (error) throw error;
  return data !== null;
}

export type DrinkChanges = Pick<NewDrink, "kind" | "name" | "wineColor" | "origin">;

/** お酒の名前・種類・ワインの色・産地を直す(登録した本人だけ。RLS と列の権限が守る。#599)。 */
export async function updateDrink(drinkId: string, input: DrinkChanges): Promise<Drink> {
  const { data, error } = await getSupabaseClient()
    .from("osake_drinks")
    .update({
      kind: input.kind,
      name: input.name.trim(),
      wine_color: input.kind === "wine" ? input.wineColor : null,
      origin_country: input.origin.country,
      origin_pref: input.origin.country === JAPAN ? input.origin.pref : null,
      origin_region: input.origin.region,
    })
    .eq("id", drinkId)
    .select(DRINK_COLUMNS)
    .single();
  if (error) throw error;
  return toDrink(data as unknown as DrinkRow);
}

export type TastingChanges = Omit<NewTasting, "id" | "photoPath" | "drinkId">;

/**
 * 記録を直す(付けた本人だけ。#599)。photoPath を渡したときだけ写真の欄も変える(null で外す)。
 * どのお酒の記録か(drink_id)は変えない(列の権限でも書き換えられない)。
 */
export async function updateTasting(tastingId: string, input: TastingChanges, photoPath?: string | null): Promise<Tasting> {
  const { data, error } = await getSupabaseClient()
    .from("osake_tastings")
    .update({
      tasted_on: input.tastedOn,
      rating: input.rating,
      body: input.body,
      axis: input.axis,
      cups: input.cups,
      scene: input.scene,
      memo: input.memo.trim() || null,
      ...(photoPath !== undefined ? { photo_path: photoPath } : {}),
    })
    .eq("id", tastingId)
    .select(TASTING_COLUMNS)
    .single();
  if (error) throw error;
  return toTasting(data as unknown as TastingRow);
}

/** 記録の写真の欄だけを変える(#599。写真を置いたあとに付ける)。 */
export async function setTastingPhoto(tastingId: string, photoPath: string | null): Promise<Tasting> {
  const { data, error } = await getSupabaseClient()
    .from("osake_tastings")
    .update({ photo_path: photoPath })
    .eq("id", tastingId)
    .select(TASTING_COLUMNS)
    .single();
  if (error) throw error;
  return toTasting(data as unknown as TastingRow);
}

/** 家族への共有の切り替え(自分のお酒だけ。RLS が守る)。 */
export async function setDrinkShared(drinkId: string, shared: boolean): Promise<void> {
  const { error } = await getSupabaseClient().from("osake_drinks").update({ shared }).eq("id", drinkId);
  if (error) throw error;
}

/**
 * お酒を消す(記録は連鎖で消える)。行を先に消し、消せたときだけ写真(photoPaths。自分のフォルダのもの)を消す(#492)。
 * 行を消せなかったら(失敗・消す権限が無い)、写真は残す(写真の欠けた記録を作らない)。
 */
export async function deleteDrink(drinkId: string, photoPaths: readonly string[] = []): Promise<void> {
  const { data, error } = await getSupabaseClient().from("osake_drinks").delete().eq("id", drinkId).select("id");
  if (error) throw error;
  if ((data ?? []).length > 0) await removePhotos(photoPaths);
}

/** 記録を1件消す。行を先に消し、消せたときだけ写真を消す(#492)。 */
export async function deleteTasting(tastingId: string, photoPaths: readonly string[] = []): Promise<void> {
  const { data, error } = await getSupabaseClient().from("osake_tastings").delete().eq("id", tastingId).select("id");
  if (error) throw error;
  if ((data ?? []).length > 0) await removePhotos(photoPaths);
}

// ---- 写真(非公開のバケット osake-labels) ----

/**
 * 写真を置く(JPEG に変換済みのもの)。上書きは許していない(Storage の権限)ので、replace なら、前の試行で置いた写真があれば
 * 消してから置き直す(やり直しの前に、写真を選び直していることがある。#733)。
 */
export async function uploadPhoto(path: string, jpeg: Blob, options: { replace?: boolean } = {}): Promise<void> {
  const bucket = getSupabaseClient().storage.from(PHOTO_BUCKET);
  const upload = () => bucket.upload(path, jpeg, { contentType: "image/jpeg", upsert: false });
  let { error } = await upload();
  if (options.replace && error && String(error.message).includes("exists")) {
    const { error: removeError } = await bucket.remove([path]);
    if (removeError) throw removeError;
    ({ error } = await upload());
  }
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
    if (error) reportHandledError("osake/remove-photos", error, { count: paths.length });
  } catch (e) {
    reportHandledError("osake/remove-photos", e, { count: paths.length });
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
