import { getSupabaseClient } from "../../platform/supabase/client";
import { sharedDb } from "../../platform/db/shared";

// 家族に見せる呼び名(共通表 user_profiles。#545)。あさ・よる・かざる・かでんで共通の値。
// 読めるのは本人と同じ家族のメンバー、書けるのは本人だけ(RLS)。退会すると消える。
// ゆめ・ごはん・いえ・お酒・えいが・たびは、それぞれのアプリの <app>_user_settings を使い続ける(同期しない)。

export const MAX_DISPLAY_NAME_LENGTH = 20;

/** 呼び名の入力を検査する。問題が無ければ null。空(呼び名を消す)は可。 */
export function validateDisplayName(input: string): string | null {
  const name = input.trim();
  if (name.length > MAX_DISPLAY_NAME_LENGTH) return `呼び名は${MAX_DISPLAY_NAME_LENGTH}文字以内で入力してください`;
  return null;
}

async function requireUserId(): Promise<string> {
  const { data } = await getSupabaseClient().auth.getUser();
  const userId = data.user?.id;
  if (!userId) throw new Error("ログインが必要です");
  return userId;
}

/** 自分の呼び名。まだ決めていなければ null。 */
export async function getMyDisplayName(): Promise<string | null> {
  const userId = await requireUserId();
  const { data, error } = await sharedDb().from("user_profiles").select("display_name").eq("user_id", userId).maybeSingle();
  if (error) throw error;
  return data?.display_name ?? null;
}

/**
 * 自分の呼び名を保存する(空なら消す)。書き換えられる列は display_name だけ(schema.sql)なので upsert は使えない。
 * まず更新し、行が無ければ追加する(ゆめノートの設定と同じ)。
 */
export async function saveMyDisplayName(input: string): Promise<string | null> {
  const problem = validateDisplayName(input);
  if (problem) throw new Error(problem);
  const userId = await requireUserId();
  const value = input.trim() || null;
  const db = sharedDb();
  const { data: updated, error: updateError } = await db.from("user_profiles").update({ display_name: value }).eq("user_id", userId).select("user_id");
  if (updateError) throw updateError;
  if ((updated ?? []).length > 0) return value;
  const { error: insertError } = await db.from("user_profiles").insert({ user_id: userId, display_name: value });
  if (insertError) throw insertError;
  return value;
}

/** 家族の呼び名(user_id → 呼び名)。自分と同じ家族のメンバーの分だけ読める。呼び名の無い人は入らない。 */
export async function listSharedDisplayNames(): Promise<Map<string, string>> {
  const { data, error } = await sharedDb().from("user_profiles").select("user_id, display_name");
  if (error) throw error;
  const names = new Map<string, string>();
  for (const row of data ?? []) {
    const name = row.display_name?.trim();
    if (name) names.set(row.user_id, name);
  }
  return names;
}
