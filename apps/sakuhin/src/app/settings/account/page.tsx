"use client";

import { DeleteAccountSection } from "@note/core/family/components/DeleteAccountSection";
import { SettingsPage } from "@note/core/platform/components/SettingsMenu";
import { SignOutSection } from "@note/core/platform/components/SignOutSection";
import { APP_NAME } from "@/lib/appConfig";
import { useAuth } from "@/lib/auth/AuthProvider";
import { clearThisDevice } from "@/lib/auth/clearThisDevice";

// 設定 › アカウント。ログアウトと退会。退会は、ほかのノートと同じアカウントなので、それらの記録も消える。
export default function AccountSettingsPage() {
  const { session, loading: authLoading } = useAuth();

  return (
    <SettingsPage title="アカウント" requireLogin signedIn={!!session} loading={authLoading}>
      <SignOutSection description="収蔵した作品はサーバーに残ります。この端末に残っている入力途中の作品は消えます。" clearThisDevice={clearThisDevice} />
      {/* 元に戻せないので、画面の最後に置く。 */}
      <DeleteAccountSection
        appId="sakuhin"
        noExportNote={<>{APP_NAME}には書き出しがありません。残したい作品の写真は、退会の前に作品を開き、写真を長押しして端末に保存してください。</>}
        clearLocal={clearThisDevice}
      />
    </SettingsPage>
  );
}
