"use client";

import { saveChildProfile as saveCoreChildProfile, type ChildProfileInput as CoreChildProfileInput } from "@note/core/family/db/childProfile";
import { MAX_NICKNAME_LENGTH, getChildren } from "@note/core/family/db/children";
import { getSupabaseClient } from "@note/core/platform/supabase/client";
import type { Child } from "@note/core/family/types/group";

// お子さまの名前・ニックネーム・顔写真・誕生日(共通の children 表。ほかのノートと共通)を扱う(docs/SPEC.md §5)。
// 誕生日は、年齢の「目安の年」(誕生年 + 年齢)に使う。かざるノートの childProfiles.ts から、館の名前を除いたもの。

export const MAX_NAME_LENGTH = 50;

export type ChildProfile = Child;

export function getChildProfiles(): Promise<ChildProfile[]> {
  return getChildren();
}

export interface ChildProfileInput {
  name: string;
  /** ニックネーム(呼び名)。空なら未設定。 */
  nickname: string;
  /** 顔写真。undefined は変えない、null は外す、File はその写真にする。 */
  photo: CoreChildProfileInput["photo"];
  /** "YYYY-MM-DD"。空なら未設定(null)。 */
  birthDate: string;
}

/** 入力の検査。問題があれば日本語のメッセージを返す。today は端末の今日("YYYY-MM-DD")。 */
export function validateChildProfile(input: ChildProfileInput, today: string): string | null {
  const name = input.name.trim();
  if (!name) return "名前を入力してください";
  if (name.length > MAX_NAME_LENGTH) return `名前は${MAX_NAME_LENGTH}文字以内で入力してください`;
  if (input.nickname.trim().length > MAX_NICKNAME_LENGTH) return `ニックネームは${MAX_NICKNAME_LENGTH}文字以内で入力してください`;
  if (input.birthDate) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(input.birthDate)) return "誕生日の形が正しくありません";
    if (input.birthDate > today) return "誕生日に未来の日付は入れられません";
  }
  return null;
}

/**
 * 名前・ニックネーム・顔写真・誕生日を保存する。家族の誰でも直せる(children の更新の RLS)。
 * 名前・ニックネーム・顔写真は、全ノート共通の手順(@note/core/family/db/childProfile。写真は端末で正方形にして送る)。
 */
export async function saveChildProfile(profile: Pick<ChildProfile, "id" | "avatar_path">, input: ChildProfileInput, today: string): Promise<void> {
  const problem = validateChildProfile(input, today);
  if (problem) throw new Error(problem);

  await saveCoreChildProfile(profile, { name: input.name, nickname: input.nickname, photo: input.photo });

  const { error } = await getSupabaseClient()
    .from("children")
    .update({ birth_date: input.birthDate || null })
    .eq("id", profile.id);
  if (error) throw error;
}

/** 画面に出す名前。ニックネームがあればそれ、なければ名前。 */
export function displayNameOf(profile: Pick<ChildProfile, "name" | "nickname">): string {
  return profile.nickname?.trim() || profile.name;
}
