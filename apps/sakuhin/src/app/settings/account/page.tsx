"use client";

import { DeleteAccountSection } from "@note/core/family/components/DeleteAccountSection";
import { SettingsPage } from "@note/core/platform/components/SettingsMenu";
import { SignOutSection } from "@note/core/platform/components/SignOutSection";
import { APP_NAME } from "@/lib/appConfig";
import { useAuth } from "@/lib/auth/AuthProvider";
import { clearThisDevice } from "@/lib/auth/clearThisDevice";

// 設定 › アカウント。ログアウトと退会。退会は、あさノート・よるノートと同じアカウントなので、それらの記録も消える。
export default function AccountSettingsPage() {
  const { session, loading: authLoading } = useAuth();

  return (
    <SettingsPage title="アカウント" requireLogin signedIn={!!session} loading={authLoading}>
      <SignOutSection description="収蔵した作品はサーバーに残ります。この端末に残っている入力途中の作品は消えます。" clearThisDevice={clearThisDevice} />
      {/* 元に戻せないので、画面の最後に置く。 */}
      <DeleteAccountSection
        appName={APP_NAME}
        otherAppName="あさノート・よるノート"
        summary={
          <>
            かざるノートの作品(写真を含む)と、<strong>あさノート・よるノートの記録(写真を含む)</strong>。同じアカウントなので、すべて消えます
          </>
        }
        clearLocal={clearThisDevice}
      />
    </SettingsPage>
  );
}
