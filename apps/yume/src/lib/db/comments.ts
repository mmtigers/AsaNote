"use client";

import { getSupabaseClient } from "@note/core/platform/supabase/client";

// ゆめのコメント(docs/SPEC.md §7.2・§9.2。yume_comments)。
// 見られる範囲は、親のゆめが見えるかどうかで決まる(RLS)。直す・消すのは、書いた人だけ(RLS)。

export const MAX_COMMENT_LENGTH = 200;

export interface DreamComment {
  id: string;
  itemId: string;
  /** 書いた人。退会した人のコメントは null(「元メンバー」と出す)。 */
  userId: string | null;
  body: string;
  createdAt: string;
  updatedAt: string;
}

const NOT_FOUND = "このコメントは見つかりませんでした。消されたか、直せなくなった可能性があります。";

/** そのゆめのコメント(古い順。§11 Y46)。 */
export async function listComments(itemId: string): Promise<DreamComment[]> {
  const { data, error } = await getSupabaseClient()
    .from("yume_comments")
    .select("id, item_id, user_id, body, created_at, updated_at")
    .eq("item_id", itemId)
    .order("created_at", { ascending: true });
  if (error) throw error;
  return (data ?? []).map((r) => ({
    id: r.id,
    itemId: r.item_id,
    userId: r.user_id,
    body: r.body,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  }));
}

/** 入力の検査。問題があれば日本語のメッセージを返す。前後の空白は保存のときに落とす。 */
export function validateCommentBody(body: string): string | null {
  const text = body.trim();
  if (!text) return "コメントを入力してください";
  if (text.length > MAX_COMMENT_LENGTH) return `コメントは${MAX_COMMENT_LENGTH}文字以内で入力してください`;
  return null;
}

/**
 * コメントを足す。id は端末で決めて送る(通信が切れて再試行しても、二重に足されない。§9.3)。
 * 前の試行が実は保存できていた(同じ id の行がある)ときは、その行を入力の内容で直す。
 */
export async function addComment(id: string, itemId: string, body: string): Promise<void> {
  const problem = validateCommentBody(body);
  if (problem) throw new Error(problem);
  const text = body.trim();
  const supabase = getSupabaseClient();
  const { error } = await supabase.from("yume_comments").insert({ id, item_id: itemId, body: text });
  if (!error) return;
  if (error.code !== "23505") throw error;
  const { error: updateError } = await supabase.from("yume_comments").update({ body: text }).eq("id", id);
  if (updateError) throw updateError;
}

/** 自分のコメントを直す。消された・直せなくなったコメントなら、そう知らせる。 */
export async function updateComment(id: string, body: string): Promise<void> {
  const problem = validateCommentBody(body);
  if (problem) throw new Error(problem);
  const { data, error } = await getSupabaseClient().from("yume_comments").update({ body: body.trim() }).eq("id", id).select("id");
  if (error) throw error;
  if ((data ?? []).length === 0) throw new Error(NOT_FOUND);
}

/** 自分のコメントを消す。すでに無ければ、消えたものとして扱う。 */
export async function deleteComment(id: string): Promise<void> {
  const { error } = await getSupabaseClient().from("yume_comments").delete().eq("id", id);
  if (error) throw error;
}

/**
 * コメントを書いた人の表示(§7.2)。呼び名があれば呼び名、無ければ自分は「自分」・ほかの人は「家族」。
 * 退会した人(userId が null)と、家族を抜けた人(今の家族に入っていない人)は「元メンバー」。
 * memberIds は今の家族の利用者の id。読めなかった(null)ときは、「元メンバー」とは言い切れないので「家族」と出す。
 */
export function commentAuthor(
  userId: string | null,
  me: string,
  names: ReadonlyMap<string, string>,
  memberIds: ReadonlySet<string> | null,
): string {
  if (userId === null) return "元メンバー";
  if (userId === me) return names.get(me) ?? "自分";
  const name = names.get(userId);
  if (name) return name;
  if (memberIds === null || memberIds.has(userId)) return "家族";
  return "元メンバー";
}

/** 直したコメントか(足したときと直したときの差が1秒を超えるもの。§11 Y48)。 */
export function isEdited(comment: Pick<DreamComment, "createdAt" | "updatedAt">): boolean {
  return new Date(comment.updatedAt).getTime() - new Date(comment.createdAt).getTime() > 1000;
}

/** コメントの日付(日本時間)。今年は「11/20」、去年以前は「2025/11/20」。時刻は出さない(§11 Y52)。 */
export function formatCommentDate(iso: string, currentYear: number): string {
  const parts = new Intl.DateTimeFormat("ja-JP", { timeZone: "Asia/Tokyo", year: "numeric", month: "numeric", day: "numeric" }).formatToParts(
    new Date(iso),
  );
  const pick = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  const year = pick("year");
  const monthDay = `${pick("month")}/${pick("day")}`;
  return year < currentYear ? `${year}/${monthDay}` : monthDay;
}
