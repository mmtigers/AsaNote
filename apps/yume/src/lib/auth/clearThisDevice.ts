"use client";

import { clearChildrenCache } from "@note/core/family/db/children";
import { clearAllDreamDrafts } from "@/lib/dreamDraft";

// この端末に残る、ログインしていた人のデータを消す(ログアウト・退会で共通。さくひんノートと同じ考え方)。
// 共有端末で、次にログインした人の画面に前の人のものが出ないようにする。
// 入力途中の下書き(SPEC §9.3)も消す。直前の一覧の控え(§13 の 11)を作ったら、ここで一緒に消す。
export async function clearThisDevice(): Promise<void> {
  clearChildrenCache();
  clearAllDreamDrafts();
}
