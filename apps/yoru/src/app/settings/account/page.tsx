"use client";

import { SettingsPage } from "@note/core/platform/components/SettingsMenu";
import { DeleteAccountSection } from "@note/core/family/components/DeleteAccountSection";
import { AuthStatus } from "@/components/AuthStatus";
import { useAuth } from "@/lib/auth/AuthProvider";
import { clearThisDevice } from "@/lib/auth/clearThisDevice";
import { APP_NAME } from "@/lib/appConfig";
import { removeThisDevicePushSubscription } from "@/lib/db/notificationSettings";

// 設定 › アカウント。ログイン中のメールアドレスとログアウト(ホームの AuthStatus と同じもの)、退会(#290)。
export default function AccountSettingsPage() {
  const { session, loading: authLoading } = useAuth();

  return (
    <SettingsPage title="アカウント" requireLogin signedIn={!!session} loading={authLoading}>
      <section aria-label="ログイン中のアカウント" className="flex flex-col gap-2 rounded-3xl border border-[var(--line)] bg-[var(--surface)] p-4 shadow-sm">
        <h2 className="text-sm font-bold">ログイン中のアカウント</h2>
        <AuthStatus />
      </section>
      {/* 元に戻せないので、画面の最後に置く。 */}
      <DeleteAccountSection
        appName={APP_NAME}
        otherAppName="あさノート"
        summary={
          <>
            {APP_NAME}の記録と、<strong>あさノートの記録(写真を含む)・かざるノートの作品(写真を含む)</strong>。同じアカウントなので、すべて消えます
          </>
        }
        exportHref="/settings/data"
        prepare={removeThisDevicePushSubscription}
        clearLocal={clearThisDevice}
      />
    </SettingsPage>
  );
}
