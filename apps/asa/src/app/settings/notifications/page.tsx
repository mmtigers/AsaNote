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
      {errorMessage && <p role="alert" className="rounded-xl bg-[var(--danger-soft)] px-4 py-3 text-sm text-[var(--danger)]">{errorMessage}</p>}
      {session && <NotificationSection admin={notificationAdmin} />}
    </SettingsPage>
  );
}
