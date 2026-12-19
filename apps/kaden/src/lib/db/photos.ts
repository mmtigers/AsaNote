"use client";

import { getSupabaseClient } from "@note/core/platform/supabase/client";

// できごとの写真(レシート・保証書・家電の写真)。実体は非公開のバケット kaden-photos の
// `<送った人の id>/<できごとの id>/<写真の id>.jpg`(supabase/schema.sql)。

export const PHOTO_BUCKET = "kaden-photos";

export function photoPath(userId: string, eventId: string, photoId: string): string {
  return `${userId}/${eventId}/${photoId}.jpg`;
}

export async function uploadPhoto(path: string, blob: Blob): Promise<void> {
  const { error } = await getSupabaseClient().storage.from(PHOTO_BUCKET).upload(path, blob, { contentType: "image/jpeg", upsert: false });
  if (error) throw error;
}

/** 実体を消す。消せなかったものがあっても、行の削除は止めない(呼び出し元で握りつぶす)。 */
export async function removePhotoFiles(paths: readonly string[]): Promise<void> {
  const list = [...new Set(paths.filter(Boolean))];
  if (!list.length) return;
  const { error } = await getSupabaseClient().storage.from(PHOTO_BUCKET).remove(list);
  if (error) throw error;
}

/** 表示用の期限つき URL(1時間)。 */
export async function signedPhotoUrls(paths: readonly string[]): Promise<Map<string, string>> {
  const list = [...new Set(paths.filter(Boolean))];
  const out = new Map<string, string>();
  if (!list.length) return out;
  const { data, error } = await getSupabaseClient().storage.from(PHOTO_BUCKET).createSignedUrls(list, 3600);
  if (error) throw error;
  for (const row of data ?? []) if (row.path && row.signedUrl) out.set(row.path, row.signedUrl);
  return out;
}
