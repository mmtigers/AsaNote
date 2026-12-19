"use client";

import { DeleteAccountSection } from "@note/core/family/components/DeleteAccountSection";
import { SettingsPage } from "@note/core/platform/components/SettingsMenu";
import { SignOutSection } from "@note/core/platform/components/SignOutSection";
import { APP_NAME } from "@/lib/appConfig";
import { useAuth } from "@/lib/auth/AuthProvider";
import { clearThisDevice } from "@/lib/auth/clearThisDevice";

// 設定 › アカウント。ログアウトと退会(さくひんノートと同じ形)。退会は、ほかのノートと同じアカウントなので、それらの記録も消える。
// 家族の記録が付いている映画は、退会の処理が先に持ち主を家族へ移す(eiga_handover_on_account_delete。supabase/schema.sql)。
export default function AccountSettingsPage() {
  const { session, loading: authLoading } = useAuth();

  return (
    <SettingsPage title="アカウント" requireLogin signedIn={!!session} loading={authLoading}>
      <SignOutSection description="観たい映画と観た記録はサーバーに残ります。" clearThisDevice={clearThisDevice} />
      {/* 元に戻せないので、画面の最後に置く。 */}
      <DeleteAccountSection
        appName={APP_NAME}
        otherAppName="あさノート・よるノート・さくひんノート・ゆめノート"
        summary={
          <>
            えいがノートの映画と観た記録(家族が付けた記録と順位は、家族に残ります)と、<strong>ほかのノートの記録</strong>。同じアカウントなので、すべて消えます
          </>
        }
        clearLocal={clearThisDevice}
      />
    </SettingsPage>
  );
}
