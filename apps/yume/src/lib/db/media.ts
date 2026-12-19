"use client";

import { fetchAllRows } from "@note/core/platform/db/fetchAllRows";
import { getSupabaseClient } from "@note/core/platform/supabase/client";
import type { ResizedImage } from "@/lib/image/resize";

// ゆめの写真とリンク(docs/SPEC.md §8・§9.2。yume_item_photos・yume_item_links と、バケット yume-photos)。
// 見られる・足せる・消せる範囲は、親のゆめが見えるかどうかで決まる(RLS)。写真・リンクの行は更新しない(足す・消すだけ)。

export const PHOTO_BUCKET = "yume-photos";
/** 署名付き URL の有効期限。URL を知っていれば期限内は誰でも開けるので、短くする(さくひん・おやノートと同じ)。 */
export const SIGNED_URL_TTL_SECONDS = 10 * 60;
/** 1件のゆめの写真の上限(感想の写真も含めた合計。DB のトリガーでも止める)。 */
export const MAX_PHOTOS = 5;
/** 1件のゆめのリンクの上限(DB のトリガーでも止める)。 */
export const MAX_LINKS = 5;
export const MAX_URL_LENGTH = 2000;
export const MAX_LINK_TITLE_LENGTH = 100;

export interface DreamPhoto {
  id: string;
  itemId: string;
  path: string;
  width: number;
  height: number;
  /** 叶ったときの感想の写真か(§7.1。§13 の 8)。 */
  forFulfilled: boolean;
}

export interface DreamLink {
  id: string;
  url: string;
  title: string | null;
}

export interface DreamMedia {
  photos: DreamPhoto[];
  links: DreamLink[];
}

/** そのゆめの写真とリンク(どちらも足した順)。 */
export async function getDreamMedia(itemId: string): Promise<DreamMedia> {
  const supabase = getSupabaseClient();
  const [photos, links] = await Promise.all([
    supabase
      .from("yume_item_photos")
      .select("id, item_id, image_path, width, height, for_fulfilled")
      .eq("item_id", itemId)
      .order("created_at", { ascending: true }),
    supabase.from("yume_item_links").select("id, url, title").eq("item_id", itemId).order("created_at", { ascending: true }),
  ]);
  if (photos.error) throw photos.error;
  if (links.error) throw links.error;
  return {
    photos: (photos.data ?? []).map((r) => ({
      id: r.id,
      itemId: r.item_id,
      path: r.image_path,
      width: r.width,
      height: r.height,
      forFulfilled: r.for_fulfilled,
    })),
    links: (links.data ?? []).map((r) => ({ id: r.id, url: r.url, title: r.title })),
  };
}

/** 見られるゆめの写真の行(足した順)。通信できないときの控えに使う(§9.3)。 */
export async function listAllPhotos(): Promise<DreamPhoto[]> {
  // 1回に返る行数の上限を超えても欠けないよう、ページに分けて全部読む(#490)。
  const supabase = getSupabaseClient();
  const rows = await fetchAllRows(() => supabase.from("yume_item_photos").select("id, item_id, image_path, width, height, for_fulfilled"), {
    order: [{ column: "created_at" }],
  });
  return rows.map((r) => ({
    id: r.id,
    itemId: r.item_id,
    path: r.image_path,
    width: r.width,
    height: r.height,
    forFulfilled: r.for_fulfilled,
  }));
}

/** 写真の表示用 URL(署名付き)。読めなかった写真は含まない。 */
export async function getPhotoUrls(paths: string[]): Promise<Map<string, string>> {
  if (paths.length === 0) return new Map();
  const { data, error } = await getSupabaseClient().storage.from(PHOTO_BUCKET).createSignedUrls(paths, SIGNED_URL_TTL_SECONDS);
  if (error) throw error;
  const urls = new Map<string, string>();
  for (const item of data) {
    if (item.path && item.signedUrl && !item.error) urls.set(item.path, item.signedUrl);
  }
  return urls;
}

/** 置き場所は `<足した人の id>/<ゆめの id>/<写真の id>.jpg`(schema.sql の yume_item_photos_path_check と同じ形)。 */
export function photoPath(userId: string, itemId: string, photoId: string): string {
  return `${userId}/${itemId}/${photoId}.jpg`;
}

/**
 * 写真を足す。写真を先に送ってから行を作る(行があるのに写真が無い、を作らない)。
 * 行を作れなかったら、送った写真を消しておく(自分のフォルダの、どの行も使っていない写真は消せる)。
 * forFulfilled は、叶ったときの感想の写真(§7.1)。
 */
export async function addPhoto(userId: string, itemId: string, image: ResizedImage, forFulfilled = false): Promise<void> {
  const supabase = getSupabaseClient();
  const id = crypto.randomUUID();
  const path = photoPath(userId, itemId, id);
  const { error: uploadError } = await supabase.storage
    .from(PHOTO_BUCKET)
    .upload(path, image.blob, { contentType: "image/jpeg", upsert: false });
  if (uploadError) throw uploadError;
  const { error } = await supabase
    .from("yume_item_photos")
    .insert({
      id,
      item_id: itemId,
      created_by: userId,
      image_path: path,
      width: image.width,
      height: image.height,
      for_fulfilled: forFulfilled,
    });
  if (!error) return;
  await supabase.storage
    .from(PHOTO_BUCKET)
    .remove([path])
    .catch((e: unknown) => console.error(e));
  throw error;
}

/** 写真を消す。実体を先に消してから行を消す(行が残っている間は、家族の誰でも実体を消せる)。 */
export async function deletePhoto(photo: Pick<DreamPhoto, "id" | "path">): Promise<void> {
  const supabase = getSupabaseClient();
  const { error: removeError } = await supabase.storage.from(PHOTO_BUCKET).remove([photo.path]);
  if (removeError) throw removeError;
  const { error } = await supabase.from("yume_item_photos").delete().eq("id", photo.id);
  if (error) throw error;
}

/** そのゆめの写真の実体を、全部消す(ゆめを消す前に呼ぶ。行はゆめと一緒に連鎖して消える)。 */
export async function removeAllPhotoFiles(itemId: string): Promise<void> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.from("yume_item_photos").select("image_path").eq("item_id", itemId);
  if (error) throw error;
  const paths = (data ?? []).map((r) => r.image_path);
  if (paths.length === 0) return;
  const { error: removeError } = await supabase.storage.from(PHOTO_BUCKET).remove(paths);
  if (removeError) throw removeError;
}

/**
 * 叶ったときの感想の写真を、実体も行も全部消す(「まだ叶っていない」に戻すとき。§11 Y39)。
 * 実体を先に消す(行が残っている間は、家族の誰でも実体を消せる)。
 */
export async function removeFulfilledPhotos(itemId: string): Promise<void> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.from("yume_item_photos").select("image_path").eq("item_id", itemId).eq("for_fulfilled", true);
  if (error) throw error;
  const paths = (data ?? []).map((r) => r.image_path);
  if (paths.length === 0) return;
  const { error: removeError } = await supabase.storage.from(PHOTO_BUCKET).remove(paths);
  if (removeError) throw removeError;
  const { error: deleteError } = await supabase.from("yume_item_photos").delete().eq("item_id", itemId).eq("for_fulfilled", true);
  if (deleteError) throw deleteError;
}

/** ゆめの写真と、叶ったときの感想の写真に分ける(どちらも足した順のまま)。 */
export function splitPhotos<T extends Pick<DreamPhoto, "forFulfilled">>(photos: readonly T[]): { dream: T[]; fulfilled: T[] } {
  return { dream: photos.filter((p) => !p.forFulfilled), fulfilled: photos.filter((p) => p.forFulfilled) };
}

export interface LinkInput {
  url: string;
  title: string;
}

/** リンクの検査。問題があれば日本語のメッセージを返す。 */
export function validateLink(input: LinkInput): string | null {
  const url = input.url.trim();
  if (!url) return "リンクの URL を入力してください";
  if (url.length > MAX_URL_LENGTH) return `リンクの URL は${MAX_URL_LENGTH}文字以内で入力してください`;
  if (!/^https?:\/\/\S+$/i.test(url)) return "リンクは https:// か http:// で始まる URL を入力してください";
  if (input.title.trim().length > MAX_LINK_TITLE_LENGTH) return `リンクのタイトルは${MAX_LINK_TITLE_LENGTH}文字以内で入力してください`;
  return null;
}

export async function addLink(itemId: string, input: LinkInput): Promise<void> {
  const problem = validateLink(input);
  if (problem) throw new Error(problem);
  const { error } = await getSupabaseClient()
    .from("yume_item_links")
    .insert({ item_id: itemId, url: input.url.trim(), title: input.title.trim() || null });
  if (error) throw error;
}

export async function deleteLink(id: string): Promise<void> {
  const { error } = await getSupabaseClient().from("yume_item_links").delete().eq("id", id);
  if (error) throw error;
}

/** 詳細に出すリンクの文字。タイトルがあればタイトル、無ければ URL。 */
export function linkLabel(link: Pick<DreamLink, "url" | "title">): string {
  return link.title?.trim() || link.url;
}
