"use client";

import { fetchAllRows } from "@note/core/platform/db/fetchAllRows";
import { getSupabaseClient } from "@note/core/platform/supabase/client";
import type { MemberSettings } from "@/lib/agePeople";
import { removeAllPhotoFiles, removeFulfilledPhotos } from "@/lib/db/media";
import {
  MAX_EMOJI_LENGTH,
  MAX_FULFILLED_NOTE_LENGTH,
  MAX_MEMO_LENGTH,
  MAX_TITLE_LENGTH,
  MAX_TRIGGER_LENGTH,
  type BalloonColor,
  type Dream,
  type DreamLabel,
  type DreamWhen,
  type WhenKind,
} from "@/lib/dreams";
import type { Database } from "@/lib/db/database.types";

// ゆめ(yume_items)の読み書き(docs/SPEC.md §4・§5・§9.2)。
// 見られる・直せる・消せる範囲はサーバー(RLS)が決める。同じ家族なら誰でも直せる・消せる。

type Row = Database["public"]["Tables"]["yume_items"]["Row"];

const COLUMNS =
  "id, created_by, title, memo, label, when_kind, when_year, when_age, when_child_id, when_user_id, when_trigger, balloon_color, emoji, fulfilled_on, fulfilled_note, created_at";

const NOT_FOUND = "このゆめは見つかりませんでした。削除されたか、見られなくなった可能性があります。";

type ListedRow = Pick<
  Row,
  | "id"
  | "created_by"
  | "title"
  | "memo"
  | "label"
  | "when_kind"
  | "when_year"
  | "when_age"
  | "when_child_id"
  | "when_user_id"
  | "when_trigger"
  | "balloon_color"
  | "emoji"
  | "fulfilled_on"
  | "fulfilled_note"
  | "created_at"
>;

export function toDream(row: ListedRow): Dream {
  return {
    id: row.id,
    createdBy: row.created_by,
    title: row.title,
    memo: row.memo,
    label: row.label as DreamLabel,
    when: {
      kind: row.when_kind as WhenKind,
      year: row.when_year,
      age: row.when_age,
      childId: row.when_child_id,
      userId: row.when_user_id,
      trigger: row.when_trigger,
    },
    color: row.balloon_color as BalloonColor | null,
    emoji: row.emoji,
    fulfilledOn: row.fulfilled_on,
    fulfilledNote: row.fulfilled_note,
    createdAt: row.created_at,
  };
}

/** 見られるゆめ(作った順の新しい順)。 */
export async function listDreams(): Promise<Dream[]> {
  // 1回に返る行数の上限を超えても欠けないよう、ページに分けて全部読む(#490)。
  const supabase = getSupabaseClient();
  const rows = await fetchAllRows(() => supabase.from("yume_items").select(COLUMNS), { order: [{ column: "created_at", ascending: false }] });
  return rows.map(toDream);
}

/** 見られる利用者の設定(自分と、同じ家族のメンバーのうち、設定を保存した人)。 */
export async function listMemberSettings(): Promise<MemberSettings[]> {
  const { data, error } = await getSupabaseClient().from("yume_user_settings").select("user_id, display_name, birth_year");
  if (error) throw error;
  return (data ?? []).map((r) => ({ userId: r.user_id, displayName: r.display_name, birthYear: r.birth_year }));
}

export interface DreamInput {
  title: string;
  memo: string;
  label: DreamLabel;
  when: DreamWhen;
  color: BalloonColor | null;
  emoji: string | null;
}

/** 種類に合わない値を落とす(DB の check 制約と同じ組み合わせにする)。 */
export function normalizeWhen(when: DreamWhen): DreamWhen {
  const none = { year: null, age: null, childId: null, userId: null, trigger: null };
  switch (when.kind) {
    case "year":
      return { ...none, kind: "year", year: when.year };
    case "age":
      return when.childId
        ? { ...none, kind: "age", age: when.age, childId: when.childId }
        : { ...none, kind: "age", age: when.age, userId: when.userId };
    case "trigger":
      return { ...none, kind: "trigger", trigger: when.trigger?.trim() ?? "" };
    default:
      return { ...none, kind: "undecided" };
  }
}

/** 入力の検査。問題があれば日本語のメッセージを返す。 */
export function validateDreamInput(input: DreamInput): string | null {
  const title = input.title.trim();
  if (!title) return "やりたいことを入力してください";
  if (title.length > MAX_TITLE_LENGTH) return `やりたいことは${MAX_TITLE_LENGTH}文字以内で入力してください`;
  if (input.memo.length > MAX_MEMO_LENGTH) return `メモは${MAX_MEMO_LENGTH}文字以内で入力してください`;
  const when = normalizeWhen(input.when);
  if (when.kind === "year" && (when.year === null || !Number.isInteger(when.year))) return "年を選んでください";
  if (when.kind === "age") {
    if (!when.childId && !when.userId) return "誰の年齢かを選んでください";
    if (when.age === null || !Number.isInteger(when.age)) return "年齢を選んでください";
  }
  if (when.kind === "trigger") {
    const trigger = when.trigger ?? "";
    if (!trigger) return "きっかけを入力してください";
    if (trigger.length > MAX_TRIGGER_LENGTH) return `きっかけは${MAX_TRIGGER_LENGTH}文字以内で入力してください`;
  }
  if (input.emoji !== null && (input.emoji.length === 0 || input.emoji.length > MAX_EMOJI_LENGTH)) return "風船の絵が正しくありません";
  return null;
}

function toValues(input: DreamInput) {
  const when = normalizeWhen(input.when);
  return {
    title: input.title.trim(),
    memo: input.memo,
    label: input.label,
    when_kind: when.kind,
    when_year: when.year,
    when_age: when.age,
    when_child_id: when.childId,
    when_user_id: when.userId,
    when_trigger: when.trigger,
    balloon_color: input.color,
    emoji: input.emoji,
  };
}

/**
 * ゆめを足す。id は端末で決めて送る(通信が切れて再試行しても、二重に足されない。§9.3)。
 * 前の試行が実は保存できていた(同じ id の行がある)ときは、その行を入力の内容で直す。
 */
export async function createDream(id: string, input: DreamInput): Promise<void> {
  const problem = validateDreamInput(input);
  if (problem) throw new Error(problem);
  const supabase = getSupabaseClient();
  const { error } = await supabase.from("yume_items").insert({ id, ...toValues(input) });
  if (!error) return;
  if (error.code !== "23505") throw error;
  const { error: updateError } = await supabase.from("yume_items").update(toValues(input)).eq("id", id);
  if (updateError) throw updateError;
}

/** ゆめを直す。消された・見られなくなったゆめなら、そう知らせる。 */
export async function updateDream(id: string, input: DreamInput): Promise<void> {
  const problem = validateDreamInput(input);
  if (problem) throw new Error(problem);
  const { data, error } = await getSupabaseClient().from("yume_items").update(toValues(input)).eq("id", id).select("id");
  if (error) throw error;
  if ((data ?? []).length === 0) throw new Error(NOT_FOUND);
}

export interface FulfillInput {
  /** 叶った日("YYYY-MM-DD"。日本時間の日付)。 */
  on: string;
  /** ひとこと感想(任意)。 */
  note: string;
}

function isRealDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const y = Number(value.slice(0, 4));
  const m = Number(value.slice(5, 7));
  const d = Number(value.slice(8, 10));
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

/** 叶った日・感想の検査(§7.1)。叶った日は今日まで(未来は選べない。過去は制限なし。§11 Y41)。 */
export function validateFulfillInput(input: FulfillInput, today: string): string | null {
  if (!input.on) return "叶った日を選んでください";
  if (!isRealDate(input.on) || input.on < "1900-01-01") return "叶った日が正しくありません";
  if (input.on > today) return "叶った日は、今日までの日を選んでください";
  if (input.note.trim().length > MAX_FULFILLED_NOTE_LENGTH) return `感想は${MAX_FULFILLED_NOTE_LENGTH}文字以内で入力してください`;
  return null;
}

/** 叶ったことにする・叶った日と感想を直す(§7.1。§11 Y40)。感想が空なら null で残す。 */
export async function fulfillDream(id: string, input: FulfillInput, today: string): Promise<void> {
  const problem = validateFulfillInput(input, today);
  if (problem) throw new Error(problem);
  const note = input.note.trim();
  const { data, error } = await getSupabaseClient()
    .from("yume_items")
    .update({ fulfilled_on: input.on, fulfilled_note: note || null })
    .eq("id", id)
    .select("id");
  if (error) throw error;
  if ((data ?? []).length === 0) throw new Error(NOT_FOUND);
}

/**
 * 「まだ叶っていない」に戻す(§7.1)。叶った日・感想と一緒に、感想の写真も消す(§11 Y39)。
 * 写真を先に消す(消せなければ、叶ったままにして知らせる)。
 */
export async function unfulfillDream(id: string): Promise<void> {
  await removeFulfilledPhotos(id);
  const { data, error } = await getSupabaseClient()
    .from("yume_items")
    .update({ fulfilled_on: null, fulfilled_note: null })
    .eq("id", id)
    .select("id");
  if (error) throw error;
  if ((data ?? []).length === 0) throw new Error(NOT_FOUND);
}

/**
 * ゆめを消す(家族の誰でもできる)。写真の実体を先に消してから、ゆめを消す(SPEC §8)。
 * 写真・リンク・コメントの行は、ゆめと一緒に消える(DB の連鎖)。
 */
export async function deleteDream(id: string): Promise<void> {
  await removeAllPhotoFiles(id);
  const { error } = await getSupabaseClient().from("yume_items").delete().eq("id", id);
  if (error) throw error;
}
