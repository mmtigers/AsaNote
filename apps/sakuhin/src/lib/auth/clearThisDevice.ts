"use client";

import { reportHandledError } from "@note/core/platform/clientErrors";
import { clearChildrenCache } from "@note/core/family/db/children";
import { clearCollectDraft } from "@/lib/collectDraft";
import { clearOfflineCache } from "@/lib/offlineCache";
import { setSelectedChildId } from "@/lib/selectedChild";

// この端末に残る、ログインしていた人のデータを消す(ログアウト・退会で共通。あさノート・よるノートと同じ考え方)。
// 共有端末で、入力途中の作品(写真を含む)・前回の一覧とサムネイル・選んでいた子どもが、次にログインした人の画面に出ないようにする。
export async function clearThisDevice(): Promise<void> {
  try {
    await clearCollectDraft();
  } catch (error) {
    console.error(error);
    reportHandledError("auth/clear-collect-draft", error);
  }
  try {
    await clearOfflineCache();
  } catch (error) {
    console.error(error);
    reportHandledError("auth/clear-offline-cache", error);
  }
  setSelectedChildId(null);
  clearChildrenCache();
}
