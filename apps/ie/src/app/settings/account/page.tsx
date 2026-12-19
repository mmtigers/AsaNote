"use client";

import { DeleteAccountSection } from "@note/core/family/components/DeleteAccountSection";
import { SettingsPage } from "@note/core/platform/components/SettingsMenu";
import { SignOutSection } from "@note/core/platform/components/SignOutSection";
import { APP_NAME } from "@/lib/appConfig";
import { useAuth } from "@/lib/auth/AuthProvider";
import { clearThisDevice } from "@/lib/auth/clearThisDevice";

// 設定 › アカウント。ログアウトと退会(さくひんノートと同じ形)。退会は、ほかのノートと同じアカウントなので、それらの記録も消える。
// 項目・チェック・メモは、退会で連鎖して消える(家族のいる人の分は、残るメンバーへ移る。supabase/schema.sql)。
export default function AccountSettingsPage() {
  const { session, loading: authLoading } = useAuth();

  return (
    <SettingsPage title="アカウント" requireLogin signedIn={!!session} loading={authLoading}>
      <SignOutSection description="毎年のこと・チェック・メモはサーバーに残ります。" clearThisDevice={clearThisDevice} />
      {/* 元に戻せないので、画面の最後に置く。 */}
      <DeleteAccountSection
        appName={APP_NAME}
        otherAppName="あさノート・よるノート・さくひんノート・ゆめノート"
        summary={
          <>
            いえノートの毎年のこと・チェック・メモ(家族のいる人は家族に残ります)と、<strong>ほかのノートの記録</strong>。同じアカウントなので、すべて消えます
          </>
        }
        clearLocal={clearThisDevice}
      />
    </SettingsPage>
  );
}
