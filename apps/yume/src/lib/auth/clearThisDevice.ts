"use client";

import { clearChildrenCache } from "@note/core/family/db/children";
import { reportHandledError } from "@note/core/platform/clientErrors";
import { clearAllDreamDrafts } from "@/lib/dreamDraft";
import { clearOfflineCache } from "@/lib/offlineCache";
import { setOffline } from "@/lib/offlineState";

// この端末に残る、ログインしていた人のデータを消す(ログアウト・退会で共通。かざるノートと同じ考え方)。
// 共有端末で、次にログインした人の画面に前の人のものが出ないようにする。
// 入力途中の下書きと、通信できないときに出す直前の一覧の控え・サムネイル(SPEC §9.3・Y60)も消す。
export async function clearThisDevice(): Promise<void> {
  clearChildrenCache();
  clearAllDreamDrafts();
  setOffline(false);
  try {
    await clearOfflineCache();
  } catch (error) {
    console.error(error);
    reportHandledError("auth/clear-offline-cache", error);
  }
}
