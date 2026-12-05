"use client";

import type { ChildPhotoChoice } from "@note/core/family/components/ChildPhotoField";
import { saveChildProfile as saveCoreChildProfile } from "@note/core/family/db/childProfile";
import { MAX_NICKNAME_LENGTH, getChildren } from "@note/core/family/db/children";
import { getSupabaseClient } from "@note/core/platform/supabase/client";
import type { Child } from "@note/core/family/types/group";

// 子どもの名前・ニックネーム・顔写真・誕生日(共通の children 表)と、館の名前(sakuhin_child_settings)をまとめて扱う(SPEC §4)。
// 子どもの一覧はオンライン時にサーバーへ直接読み書きする(あさノート・よるノートの children.ts と同じ方式)。

export const MAX_NAME_LENGTH = 50;
export const MAX_MUSEUM_NAME_LENGTH = 30;

export interface ChildProfile extends Child {
  /** 館の名前。設定していなければ null(画面では既定の名前を出す)。 */
  museum_name: string | null;
}

/** 館の名前の既定(「はなの美術館」)。男の子にも違和感がないよう、「ちゃん」は付けない。 */
export function defaultMuseumName(childName: string): string {
  return `${childName}の美術館`;
}

export function museumNameOf(profile: Pick<ChildProfile, "name" | "museum_name">): string {
  return profile.museum_name?.trim() || defaultMuseumName(profile.name);
}

export async function getChildProfiles(): Promise<ChildProfile[]> {
  const children = await getChildren();
  if (children.length === 0) return [];
  const { data, error } = await getSupabaseClient()
    .from("sakuhin_child_settings")
    .select("child_id, museum_name")
    .in(
      "child_id",
      children.map((c) => c.id),
    );
  if (error) throw error;
  const names = new Map((data ?? []).map((row: { child_id: string; museum_name: string | null }) => [row.child_id, row.museum_name]));
  return children.map((child) => ({ ...child, museum_name: names.get(child.id) ?? null }));
}

export interface ChildProfileInput {
  name: string;
  /** ニックネーム(呼び名)。空なら未設定。 */
  nickname: string;
  /** 顔写真。undefined は変えない、null は外す、File はその写真にする。 */
  photo: ChildPhotoChoice;
  /** "YYYY-MM-DD"。空なら未設定(null)。 */
  birthDate: string;
  /** 空なら既定の名前を使う(null で保存)。 */
  museumName: string;
}

/** 入力の検査。問題があれば日本語のメッセージを返す。today は日本時間の今日("YYYY-MM-DD")。 */
export function validateChildProfile(input: ChildProfileInput, today: string): string | null {
  const name = input.name.trim();
  if (!name) return "名前を入力してください";
  if (name.length > MAX_NAME_LENGTH) return `名前は${MAX_NAME_LENGTH}文字以内で入力してください`;
  if (input.nickname.trim().length > MAX_NICKNAME_LENGTH) return `ニックネームは${MAX_NICKNAME_LENGTH}文字以内で入力してください`;
  if (input.birthDate) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(input.birthDate)) return "誕生日の形が正しくありません";
    if (input.birthDate > today) return "誕生日に未来の日付は入れられません";
  }
  if (input.museumName.trim().length > MAX_MUSEUM_NAME_LENGTH) {
    return `館の名前は${MAX_MUSEUM_NAME_LENGTH}文字以内で入力してください`;
  }
  return null;
}

/**
 * 名前・ニックネーム・顔写真・誕生日・館の名前を保存する。家族の誰でも直せる(children の更新の RLS。SPEC §11 D10)。
 * 名前・ニックネーム・顔写真は、4つのアプリ共通の手順(@note/core/family/db/childProfile。写真は端末で正方形にして送る)。
 * 館の名前は、子どもごとに1行(child_id が主キー)。更新できる列は museum_name だけに絞っている(schema.sql)ので、
 * upsert(child_id も更新対象に含める)は使えない。まず更新し、行が無ければ追加する。
 */
export async function saveChildProfile(
  profile: Pick<ChildProfile, "id" | "avatar_path">,
  input: ChildProfileInput,
  today: string,
): Promise<void> {
  const problem = validateChildProfile(input, today);
  if (problem) throw new Error(problem);
  const childId = profile.id;
  const supabase = getSupabaseClient();

  await saveCoreChildProfile(profile, { name: input.name, nickname: input.nickname, photo: input.photo });

  const { error: childError } = await supabase
    .from("children")
    .update({ birth_date: input.birthDate || null })
    .eq("id", childId);
  if (childError) throw childError;

  const museumName = input.museumName.trim() || null;
  const { data: updated, error: updateError } = await supabase
    .from("sakuhin_child_settings")
    .update({ museum_name: museumName })
    .eq("child_id", childId)
    .select("child_id");
  if (updateError) throw updateError;
  if ((updated ?? []).length > 0) return;
  const { error: insertError } = await supabase.from("sakuhin_child_settings").insert({ child_id: childId, museum_name: museumName });
  if (insertError) throw insertError;
}

/** 画面に出す名前。ニックネームがあればそれ、なければ名前。 */
export function displayNameOf(profile: Pick<ChildProfile, "name" | "nickname">): string {
  return profile.nickname?.trim() || profile.name;
}
