"use client";

import { useState } from "react";
import { SettingsPage } from "@note/core/platform/components/SettingsMenu";
import { useAuth } from "@/lib/auth/AuthProvider";
import { NotificationSection } from "./NotificationSection";
import { useNotificationSettings } from "./useNotificationSettings";

// 設定 › 通知。未入力のリマインドと、パートナーの記録・コメントの通知。
export default function NotificationSettingsPage() {
  const { session, loading: authLoading } = useAuth();
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const notificationAdmin = useNotificationSettings(session?.user.id, setErrorMessage);

  return (
    <SettingsPage title="通知" requireLogin signedIn={!!session} loading={authLoading}>
      {errorMessage && <p className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-600">{errorMessage}</p>}
      {session && <NotificationSection admin={notificationAdmin} />}
    </SettingsPage>
  );
}
