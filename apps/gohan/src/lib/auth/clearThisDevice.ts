"use client";

import { clearChildrenCache } from "@note/core/family/db/children";

// この端末に残る、ログインしていた人のデータを消す(ログアウト・退会で共通。さくひんノートと同じ考え方)。
// 共有端末で、次にログインした人の画面に前の人のものが出ないようにする。ごはんノートは端末に記録を持たない。
export async function clearThisDevice(): Promise<void> {
  clearChildrenCache();
}
