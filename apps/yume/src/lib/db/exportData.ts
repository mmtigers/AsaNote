"use client";

import { getSupabaseClient } from "@note/core/platform/supabase/client";
import type { DreamComment } from "@/lib/db/comments";

// 書き出し用に、見られるゆめのリンクとコメントを、まとめて読む(docs/SPEC.md §7.3)。
// 見られる範囲は、親のゆめが見えるかどうかで決まる(RLS)ので、読んだものがそのまま「見られる項目」になる。

export interface ExportLink {
  itemId: string;
  url: string;
  title: string | null;
}

/** 見られるゆめのリンク(足した順)。 */
export async function listAllLinks(): Promise<ExportLink[]> {
  const { data, error } = await getSupabaseClient().from("yume_item_links").select("item_id, url, title").order("created_at", { ascending: true });
  if (error) throw error;
  return (data ?? []).map((r) => ({ itemId: r.item_id, url: r.url, title: r.title }));
}

/** 見られるゆめのコメント(古い順)。 */
export async function listAllComments(): Promise<DreamComment[]> {
  const { data, error } = await getSupabaseClient()
    .from("yume_comments")
    .select("id, item_id, user_id, body, created_at, updated_at")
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
