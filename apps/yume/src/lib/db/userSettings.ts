"use client";

import { getSupabaseClient } from "@note/core/platform/supabase/client";

// 利用者ごとの設定(呼び名・生まれ年。SPEC §6・§9.2 の yume_user_settings)。
// 呼び名は「自分」のラベルとコメントの作者の表示に、生まれ年は「自分が60歳になったら」の目安の年に使う。
// 読めるのは本人と同じ家族のメンバー、書けるのは本人だけ(RLS)。

export const MAX_DISPLAY_NAME_LENGTH = 20;
/** 生まれ年の選択肢の、いちばん古い年(SPEC §11。新しい方は今年)。 */
export const OLDEST_BIRTH_YEAR = 1930;

export interface UserSettings {
  displayName: string | null;
  birthYear: number | null;
}

export const EMPTY_USER_SETTINGS: UserSettings = { displayName: null, birthYear: null };

/** 生まれ年の選択肢(今年から OLDEST_BIRTH_YEAR まで、新しい順)。 */
export function birthYearOptions(currentYear: number): number[] {
  const years: number[] = [];
  for (let y = currentYear; y >= OLDEST_BIRTH_YEAR; y--) years.push(y);
  return years;
}

/** 入力の検査。問題があれば日本語のメッセージを返す。 */
export function validateUserSettings(input: UserSettings, currentYear: number): string | null {
  const name = input.displayName?.trim() ?? "";
  if (name.length > MAX_DISPLAY_NAME_LENGTH) return `呼び名は${MAX_DISPLAY_NAME_LENGTH}文字以内で入力してください`;
  if (input.birthYear !== null && (!Number.isInteger(input.birthYear) || input.birthYear < OLDEST_BIRTH_YEAR || input.birthYear > currentYear)) {
    return "生まれ年が正しくありません";
  }
  return null;
}

/** 自分の設定。まだ保存していなければ、どちらも null。 */
export async function getMyUserSettings(userId: string): Promise<UserSettings> {
  const { data, error } = await getSupabaseClient()
    .from("yume_user_settings")
    .select("display_name, birth_year")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw error;
  if (!data) return EMPTY_USER_SETTINGS;
  return { displayName: data.display_name, birthYear: data.birth_year };
}

/**
 * 自分の設定を保存する。更新できる列は display_name・birth_year だけに絞っている(schema.sql)ので、
 * upsert(user_id も更新対象に含める)は使えない。まず更新し、行が無ければ追加する(さくひんノートの館の名前と同じ)。
 */
export async function saveMyUserSettings(userId: string, input: UserSettings, currentYear: number): Promise<void> {
  const problem = validateUserSettings(input, currentYear);
  if (problem) throw new Error(problem);
  const values = { display_name: input.displayName?.trim() || null, birth_year: input.birthYear };
  const supabase = getSupabaseClient();

  const { data: updated, error: updateError } = await supabase
    .from("yume_user_settings")
    .update(values)
    .eq("user_id", userId)
    .select("user_id");
  if (updateError) throw updateError;
  if ((updated ?? []).length > 0) return;
  const { error: insertError } = await supabase.from("yume_user_settings").insert({ user_id: userId, ...values });
  if (insertError) throw insertError;
}
