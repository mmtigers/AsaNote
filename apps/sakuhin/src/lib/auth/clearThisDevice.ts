"use client";

import { reportHandledError } from "@note/core/clientErrors";
import { clearChildrenCache } from "@note/core/db/children";
import { clearCollectDraft } from "@/lib/collectDraft";
import { setSelectedChildId } from "@/lib/selectedChild";

// この端末に残る、ログインしていた人のデータを消す(ログアウト・退会で共通。あさノート・よるノートと同じ考え方)。
// 共有端末で、入力途中の作品(写真を含む)や選んでいた子どもが、次にログインした人の画面に出ないようにする。
export async function clearThisDevice(): Promise<void> {
  try {
    await clearCollectDraft();
  } catch (error) {
    console.error(error);
    reportHandledError("auth/clear-collect-draft", error);
  }
  setSelectedChildId(null);
  clearChildrenCache();
}
