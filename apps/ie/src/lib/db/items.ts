"use client";

import { reportHandledError } from "@note/core/platform/clientErrors";
import { fetchAllRows } from "@note/core/platform/db/fetchAllRows";
import { getSupabaseClient } from "@note/core/platform/supabase/client";
import { MAX_CHECK_LENGTH, MAX_MEMO_LENGTH, MAX_TITLE_LENGTH, cleanText, type Check, type Item } from "@/lib/progress";
import type { Preset } from "@/lib/presets";

// 項目・チェック・メモの読み書き(docs/SPEC.md §4・§8)。見られる・直せる範囲はサーバー(RLS)が決める。

const ITEM_COLUMNS = "id, title, month, ie_checks(id, item_id, year, text, sort, done_on, done_by), ie_memos(year, body)";

interface ListedItem {
  id: string;
  title: string;
  month: number;
  ie_checks: { id: string; item_id: string; year: number; text: string; sort: number; done_on: string | null; done_by: string | null }[] | null;
  ie_memos: { year: number; body: string }[] | null;
}

function toItem(row: ListedItem): Item {
  const memos: Record<number, string> = {};
  for (const m of row.ie_memos ?? []) if (m.body) memos[m.year] = m.body;
  return {
    id: row.id,
    title: row.title,
    month: row.month,
    checks: (row.ie_checks ?? []).map((c) => ({ id: c.id, itemId: c.item_id, year: c.year, text: c.text, sort: c.sort, doneOn: c.done_on, doneBy: c.done_by })),
    memos,
  };
}

/** 年またぎの写しを済ませてから、見える項目をすべて読む。 */
export async function loadItems(year: number): Promise<Item[]> {
  const supabase = getSupabaseClient();
  const { error: rollError } = await supabase.rpc("ie_roll_year", { p_year: year });
  if (rollError) throw rollError;
  // 1回に返る行数の上限を超えても欠けないよう、ページに分けて全部読む(#490)。
  const rows = await fetchAllRows(() => supabase.from("ie_items").select(ITEM_COLUMNS), { order: [{ column: "month" }, { column: "created_at" }] });
  return rows.map((row) => toItem(row as unknown as ListedItem));
}

export interface NewItem {
  /** 項目の id。足す画面ごとに決めておくと、やり直しても同じ項目になる(二重にならない。#487)。 */
  id?: string;
  title: string;
  month: number;
  /** その年に入れるチェック。空なら、項目の名前を1つのチェックにする(SPEC §4)。 */
  checks: string[];
}

/** 重なり(同じ id の行がすでにある)の誤り。やり直しで、前の試行の項目が入っていたときに起きる。 */
const isDuplicate = (error: { code?: string } | null) => error?.code === "23505";

/**
 * 項目を足し、その年のチェックも入れる。足した項目を返す。
 * 2つの表に順に書くので(docs/MONOREPO.md「複数行の保存」。#487):
 * - id を渡せば、やり直しても同じ項目になる(前の試行の項目が残っていれば、いまの入力に直し、チェックを入れ直す)。
 * - チェックで失敗したら、足した項目を消して戻す(チェックの無い項目を残さない)。
 */
export async function addItem(input: NewItem, year: number): Promise<Item> {
  const title = cleanText(input.title, MAX_TITLE_LENGTH);
  if (!title) throw new Error("名前を入れてください");
  const texts = input.checks.flatMap((t) => cleanText(t, MAX_CHECK_LENGTH) ?? []);
  if (texts.length === 0) texts.push(title.slice(0, MAX_CHECK_LENGTH));
  const supabase = getSupabaseClient();
  const id = input.id ?? crypto.randomUUID();
  const { error } = await supabase.from("ie_items").insert({ id, title, month: input.month });
  if (error && !isDuplicate(error)) throw error;
  try {
    if (error) {
      const { data: updated, error: updateError } = await supabase.from("ie_items").update({ title, month: input.month }).eq("id", id).select("id");
      if (updateError) throw updateError;
      if ((updated ?? []).length === 0) throw error;
      // 前の試行で入ったチェックがあれば、入れ直す(この項目は、まだ自分しか知らない新しい項目)。
      const { error: clearError } = await supabase.from("ie_checks").delete().eq("item_id", id);
      if (clearError) throw clearError;
    }
    const rows = texts.map((text, sort) => ({ item_id: id, year, text, sort }));
    const { data, error: checkError } = await supabase.from("ie_checks").insert(rows).select("id, item_id, year, text, sort, done_on, done_by");
    if (checkError) throw checkError;
    return toItem({ id, title, month: input.month, ie_checks: data ?? [], ie_memos: [] });
  } catch (e) {
    const { error: undoError } = await supabase.from("ie_items").delete().eq("id", id);
    if (undoError) reportHandledError("ie/item-undo", undoError);
    throw e;
  }
}

export async function addPreset(preset: Preset, year: number): Promise<Item> {
  return addItem({ title: preset.title, month: preset.month, checks: preset.checks }, year);
}

export async function updateItem(id: string, values: { title: string; month: number }): Promise<void> {
  const title = cleanText(values.title, MAX_TITLE_LENGTH);
  if (!title) throw new Error("名前を入れてください");
  const { error } = await getSupabaseClient().from("ie_items").update({ title, month: values.month }).eq("id", id);
  if (error) throw error;
}

export async function deleteItem(id: string): Promise<void> {
  const { error } = await getSupabaseClient().from("ie_items").delete().eq("id", id);
  if (error) throw error;
}

/** チェックを足す。並びは、その年のいちばん後ろ。 */
export async function addCheck(item: Item, year: number, text: string): Promise<Check> {
  const clean = cleanText(text, MAX_CHECK_LENGTH);
  if (!clean) throw new Error("やることを入れてください");
  const sorts = item.checks.filter((c) => c.year === year).map((c) => c.sort);
  const sort = sorts.length ? Math.max(...sorts) + 1 : 0;
  if (sort > 999) throw new Error("チェックが多すぎます");
  const { data, error } = await getSupabaseClient()
    .from("ie_checks")
    .insert({ item_id: item.id, year, text: clean, sort })
    .select("id, item_id, year, text, sort, done_on, done_by")
    .single();
  if (error) throw error;
  return { id: data.id, itemId: data.item_id, year: data.year, text: data.text, sort: data.sort, doneOn: data.done_on, doneBy: data.done_by };
}

export async function deleteCheck(id: string): Promise<void> {
  const { error } = await getSupabaseClient().from("ie_checks").delete().eq("id", id);
  if (error) throw error;
}

/** 済み/まだ を切り替える。済みにした日(today)と人(userId)を付ける。 */
export async function setCheckDone(id: string, done: boolean, userId: string, today: string): Promise<void> {
  const values = done ? { done_on: today, done_by: userId } : { done_on: null, done_by: null };
  const { error } = await getSupabaseClient().from("ie_checks").update(values).eq("id", id);
  if (error) throw error;
}

/** その年のメモを保存する。空にしたら行を消す。更新できる列を絞っているので upsert は使えない。 */
export async function saveMemo(itemId: string, year: number, body: string): Promise<void> {
  const text = body.trim().slice(0, MAX_MEMO_LENGTH);
  const supabase = getSupabaseClient();
  if (!text) {
    const { error } = await supabase.from("ie_memos").delete().eq("item_id", itemId).eq("year", year);
    if (error) throw error;
    return;
  }
  const { data, error } = await supabase.from("ie_memos").update({ body: text }).eq("item_id", itemId).eq("year", year).select("item_id");
  if (error) throw error;
  if ((data ?? []).length > 0) return;
  const { error: insertError } = await supabase.from("ie_memos").insert({ item_id: itemId, year, body: text });
  if (insertError) throw insertError;
}
