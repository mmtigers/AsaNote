"use client";

import { DeleteAccountSection } from "@note/core/family/components/DeleteAccountSection";
import { SettingsPage } from "@note/core/platform/components/SettingsMenu";
import { SignOutSection } from "@note/core/platform/components/SignOutSection";
import { APP_NAME } from "@/lib/appConfig";
import { useAuth } from "@/lib/auth/AuthProvider";
import { clearThisDevice } from "@/lib/auth/clearThisDevice";

// 設定 › アカウント。ログアウトと退会(かざるノートと同じ形)。退会は、ほかのノートと同じアカウントなので、それらの記録も消える。
// レシピの写真・スクショは、退会の処理(supabase/functions/_shared/deleteAccountHandler.ts)が消す。家族へ移ったレシピの分は残す。
export default function AccountSettingsPage() {
  const { session, loading: authLoading } = useAuth();

  return (
    <SettingsPage title="アカウント" requireLogin signedIn={!!session} loading={authLoading}>
      <SignOutSection description="レシピと記録はサーバーに残ります。" clearThisDevice={clearThisDevice} />
      {/* 元に戻せないので、画面の最後に置く。 */}
      <DeleteAccountSection
        appId="gohan"
        note={<>{APP_NAME}のレシピ・記録(写真を含む)は、家族のいる人は家族に残ります。</>}
        exportHref="/settings/data"
        clearLocal={clearThisDevice}
      />
    </SettingsPage>
  );
}
