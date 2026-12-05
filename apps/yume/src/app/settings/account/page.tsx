"use client";

import { SettingsPage } from "@note/core/platform/components/SettingsMenu";
import { SignOutSection } from "@/components/SignOutSection";
import { useAuth } from "@/lib/auth/AuthProvider";

// 設定 › アカウント。いまはログアウトだけ。
// 退会は、ゆめの写真も消せるように退会の処理(delete-account)を広げてから足す(SPEC §13 の 12)。
export default function AccountSettingsPage() {
  const { session, loading: authLoading } = useAuth();

  return (
    <SettingsPage title="アカウント" requireLogin signedIn={!!session} loading={authLoading}>
      <SignOutSection />
    </SettingsPage>
  );
}
