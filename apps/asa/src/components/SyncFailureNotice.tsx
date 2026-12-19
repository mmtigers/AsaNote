"use client";

import { SyncFailureNotice as SyncFailureNoticeView } from "@note/core/childRecord/components/SyncFailureNotice";
import { usePendingSyncCount } from "@/lib/db/queries";
import { pullFromCloud, syncPendingChanges } from "@/lib/db/sync";
import { dismissSyncFailureNotice, getSyncFailing, useSyncFailing } from "@/lib/db/syncStatus";

/** 「今すぐ送る」(#547): 送れていない記録を送り、クラウドの変更も読み直す。どちらもうまくいけば同期状態の失敗が解ける。 */
export async function retrySyncNow(): Promise<boolean> {
  await syncPendingChanges();
  await pullFromCloud();
  return !getSyncFailing();
}

// 表示は @note/core。このアプリの同期状態(syncStatus)・未送信の件数(ヘッダーの「未同期N件」と同じ数)・送り直しを渡す。
export function SyncFailureNotice() {
  const failing = useSyncFailing();
  const pendingCount = usePendingSyncCount();
  return (
    <SyncFailureNoticeView
      failing={failing}
      onDismiss={dismissSyncFailureNotice}
      pendingCount={pendingCount ?? 0}
      onRetry={retrySyncNow}
    />
  );
}
