"use client";

import { DeleteAccountSection } from "@note/core/family/components/DeleteAccountSection";
import { SettingsPage } from "@note/core/platform/components/SettingsMenu";
import { SignOutSection } from "@note/core/platform/components/SignOutSection";
import { APP_NAME } from "@/lib/appConfig";
import { useAuth } from "@/lib/auth/AuthProvider";
import { clearThisDevice } from "@/lib/auth/clearThisDevice";

// 設定 › アカウント。ログアウトと退会(SPEC §9.2・§11 Y61・Y62)。退会は、ほかのノートと同じアカウントなので、それらの記録も消える。
// ゆめの写真は、退会の処理(supabase/functions/_shared/deleteAccountHandler.ts)が消す。家族へ引き継がれたゆめの分は残す。
// 退会したら、この端末の下書き・控え(IndexedDB)も消す(clearThisDevice)。
export default function AccountSettingsPage() {
  const { session, loading: authLoading } = useAuth();

  return (
    <SettingsPage title="アカウント" requireLogin signedIn={!!session} loading={authLoading}>
      <SignOutSection description="ゆめはサーバーに残ります。この端末に残っている入力途中の内容は消えます。" clearThisDevice={clearThisDevice} />
      {/* 元に戻せないので、画面の最後に置く。 */}
      <DeleteAccountSection
        appName={APP_NAME}
        otherAppName="あさノート・よるノート・かざるノート・ごはんノート"
        exportHref="/settings/export"
        summary={
          <>
            あなたが作ったゆめ(写真・リンクを含む。家族のいる人は家族に引き継がれ、残ります)と、<strong>ほかのノートの記録</strong>。同じアカウントなので、すべて消えます
          </>
        }
        details={<>あなたが書いたコメントは、家族の画面に「元メンバー」として残ります(家族がいないときは、ゆめと一緒に消えます)</>}
        clearLocal={clearThisDevice}
      />
    </SettingsPage>
  );
}
