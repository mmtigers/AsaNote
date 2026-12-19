"use client";

import { getSupabaseClient } from "@note/core/platform/supabase/client";

// 利用者ごとの設定(呼び名。docs/SPEC.md §2 の tabi_user_settings)。
// 呼び名は、家族の場所・記録に「〇〇が登録・共有している場所です」「〇〇の記録」のように出す。読めるのは本人と同じ家族のメンバー、書けるのは本人だけ(RLS)。

export const MAX_DISPLAY_NAME_LENGTH = 20;

export interface UserSettings {
  displayName: string | null;
}

export const EMPTY_USER_SETTINGS: UserSettings = { displayName: null };

export function validateUserSettings(input: UserSettings): string | null {
  const name = input.displayName?.trim() ?? "";
  if (name.length > MAX_DISPLAY_NAME_LENGTH) return `呼び名は${MAX_DISPLAY_NAME_LENGTH}文字以内で入力してください`;
  return null;
}

/** 自分の設定。まだ保存していなければ null。 */
export async function getMyUserSettings(userId: string): Promise<UserSettings> {
  const { data, error } = await getSupabaseClient().from("tabi_user_settings").select("display_name").eq("user_id", userId).maybeSingle();
  if (error) throw error;
  if (!data) return EMPTY_USER_SETTINGS;
  return { displayName: data.display_name };
}

/**
 * 自分の設定を保存する。更新できる列は display_name だけに絞っている(schema.sql)ので、upsert は使えない。
 * まず更新し、行が無ければ追加する(ゆめノートと同じ)。
 */
export async function saveMyUserSettings(userId: string, input: UserSettings): Promise<void> {
  const problem = validateUserSettings(input);
  if (problem) throw new Error(problem);
  const values = { display_name: input.displayName?.trim() || null };
  const supabase = getSupabaseClient();
  const { data: updated, error: updateError } = await supabase.from("tabi_user_settings").update(values).eq("user_id", userId).select("user_id");
  if (updateError) throw updateError;
  if ((updated ?? []).length > 0) return;
  const { error: insertError } = await supabase.from("tabi_user_settings").insert({ user_id: userId, ...values });
  if (insertError) throw insertError;
}
