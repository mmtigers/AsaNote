"use client";

import { SettingsPage } from "@note/core/platform/components/SettingsMenu";
import { RecordCountCheck } from "@note/core/childRecord/components/RecordCountCheck";
import { DeleteAccountSection } from "@note/core/family/components/DeleteAccountSection";
import { AuthStatus } from "@/components/AuthStatus";
import { useAuth } from "@/lib/auth/AuthProvider";
import { clearThisDevice } from "@/lib/auth/clearThisDevice";
import { removeThisDevicePushSubscription } from "@/lib/db/notificationSettings";
import { checkRecordCounts } from "@/lib/db/records";

// 設定 › アカウント。ログイン中のメールアドレスとログアウト(ログアウトはここだけ。押すと確認を出す。#532)、退会(#290)。
export default function AccountSettingsPage() {
  const { session, loading: authLoading } = useAuth();

  return (
    <SettingsPage title="アカウント" requireLogin signedIn={!!session} loading={authLoading}>
      <section aria-label="ログイン中のアカウント" className="flex flex-col gap-2 rounded-3xl border border-[var(--line)] bg-[var(--surface)] p-4 shadow-sm">
        <h2 className="text-sm font-bold">ログイン中のアカウント</h2>
        <AuthStatus />
        <RecordCountCheck check={checkRecordCounts} />
      </section>
      {/* 元に戻せないので、画面の最後に置く。 */}
      <DeleteAccountSection
        appId="yoru"
        exportHref="/settings/data"
        prepare={removeThisDevicePushSubscription}
        clearLocal={clearThisDevice}
      />
    </SettingsPage>
  );
}
