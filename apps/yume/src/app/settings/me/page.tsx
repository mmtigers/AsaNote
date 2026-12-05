"use client";

import { useEffect, useState } from "react";
import { reportHandledError } from "@note/core/platform/clientErrors";
import { SettingsPage } from "@note/core/platform/components/SettingsMenu";
import { describeErrorForUser } from "@note/core/platform/errors";
import { MySettingsSection } from "@/components/MySettingsSection";
import { useAuth } from "@/lib/auth/AuthProvider";
import { getMyUserSettings, type UserSettings } from "@/lib/db/userSettings";

// 設定 › 自分の情報。呼び名と生まれ年(SPEC §6・§9.2)。
export default function MySettingsPage() {
  const { session, loading: authLoading } = useAuth();
  const userId = session?.user.id ?? null;
  const [settings, setSettings] = useState<UserSettings | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (authLoading || !userId) return;
    let cancelled = false;
    getMyUserSettings(userId).then(
      (loaded) => {
        if (!cancelled) setSettings(loaded);
      },
      (e: unknown) => {
        console.error(e);
        reportHandledError("settings/yume-user-settings", e);
        if (cancelled) return;
        setErrorMessage(describeErrorForUser(e, "自分の情報の読み込みに失敗しました"));
      },
    );
    return () => {
      cancelled = true;
    };
  }, [authLoading, userId]);

  return (
    <SettingsPage
      title="自分の情報"
      requireLogin
      signedIn={!!userId}
      loading={authLoading || (!!userId && settings === null && errorMessage === null)}
    >
      {errorMessage && (
        <p role="alert" className="rounded-xl bg-[var(--holiday-soft)] px-4 py-3 text-sm text-[var(--holiday)]">
          {errorMessage}
        </p>
      )}
      {userId && settings && (
        <MySettingsSection
          userId={userId}
          initial={settings}
          currentYear={new Date().getFullYear()}
          onSaved={setSettings}
          onError={setErrorMessage}
        />
      )}
    </SettingsPage>
  );
}
