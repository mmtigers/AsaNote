"use client";

import { getSupabaseClient } from "@note/core/supabase/client";
import { MAX_MEMO_LENGTH, MAX_TITLE_LENGTH, type FrameChoice, type WorkKind } from "@/constants/works";
import type { PreparedImages } from "@/lib/image/canvas";

// 作品の収蔵(docs/SPEC.md §5.2・§5.6・§7・§8)。
//   1. 写真(本体・サムネイル)を、収蔵した人のフォルダへ先に送る。
//   2. 作品の行を作る。
//   3. 行を作れなかったら、送った写真を消す(行があるのに写真が無い、を作らない)。
// 作品の id は端末で決める。再試行しても同じ行・同じ写真になり、二重に収蔵されない。

export const WORKS_BUCKET = "sakuhin-works";

export interface WorkInput {
  id: string;
  childId: string;
  madeOn: string;
  title: string;
  kind: WorkKind;
  memo: string;
  frame: FrameChoice;
  isFeatured: boolean;
  keepOriginal: boolean;
}

export function imagePathFor(userId: string, workId: string): string {
  return `${userId}/${workId}.jpg`;
}

export function thumbPathFor(userId: string, workId: string): string {
  return `${userId}/${workId}_thumb.jpg`;
}

/** 入力の検査。問題があれば日本語のメッセージを返す。today は今日("YYYY-MM-DD")。 */
export function validateWork(input: WorkInput, today: string): string | null {
  if (!input.childId) return "作者(お子さま)を選んでください";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.madeOn)) return "制作日を入れてください";
  if (input.madeOn > today) return "制作日に未来の日付は入れられません";
  if (input.title.trim().length > MAX_TITLE_LENGTH) return `タイトルは${MAX_TITLE_LENGTH}文字以内で入力してください`;
  if (input.memo.trim().length > MAX_MEMO_LENGTH) return `メモは${MAX_MEMO_LENGTH}文字以内で入力してください`;
  return null;
}

// 再試行で、前回すでに送れていた写真(同じパス)は、送れたものとして扱う。
function isAlreadyExists(error: { message?: string; statusCode?: string | number } | null): boolean {
  if (!error) return false;
  return String(error.statusCode) === "409" || /already exists|Duplicate/i.test(error.message ?? "");
}

/**
 * 作品を収蔵する。成功して戻ったときだけ、サーバーに保存できている(§5.6 の「手放しても大丈夫」はこの後に出す)。
 * 失敗したら例外を投げる。入力と画像は呼び出し側に残るので、同じ id のまま再試行できる。
 */
export async function saveWork(input: WorkInput, images: PreparedImages, today: string): Promise<void> {
  const problem = validateWork(input, today);
  if (problem) throw new Error(problem);

  const supabase = getSupabaseClient();
  const { data: userData } = await supabase.auth.getUser();
  const userId = userData.user?.id;
  if (!userId) throw new Error("ログインが必要です");

  const imagePath = imagePathFor(userId, input.id);
  const thumbPath = thumbPathFor(userId, input.id);
  const bucket = supabase.storage.from(WORKS_BUCKET);

  for (const [path, blob] of [
    [imagePath, images.image],
    [thumbPath, images.thumb],
  ] as const) {
    const { error } = await bucket.upload(path, blob, { contentType: "image/jpeg", upsert: false });
    if (error && !isAlreadyExists(error)) throw error;
  }

  const { error } = await supabase.from("sakuhin_works").insert({
    id: input.id,
    child_id: input.childId,
    made_on: input.madeOn,
    title: input.title.trim(),
    kind: input.kind,
    memo: input.memo.trim(),
    frame: input.frame,
    is_featured: input.isFeatured,
    keep_original: input.keepOriginal,
    image_path: imagePath,
    thumb_path: thumbPath,
    width: images.width,
    height: images.height,
  });
  if (!error) return;
  // 前回の収蔵が成功していて、応答だけが届かなかった(同じ id の行がある)なら、収蔵できている。
  if (error.code === "23505") return;

  // 行を作れなかった: 送った写真を消す(自分のフォルダの、どの作品も使っていない写真は消せる)。失敗しても元のエラーを伝える。
  try {
    await bucket.remove([imagePath, thumbPath]);
  } catch (cleanupError) {
    console.error(cleanupError);
  }
  throw error;
}
