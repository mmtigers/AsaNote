"use client";

import { useCallback, useEffect, useState } from "react";
import { SettingsPage } from "@note/core/platform/components/SettingsMenu";
import { runAction } from "@note/core/family/group/runAction";
import { useChildrenAdmin } from "@note/core/family/group/useChildrenAdmin";
import { useAuth } from "@/lib/auth/AuthProvider";
import { useNotificationSettings } from "../notifications/useNotificationSettings";
import { LiaisonSection } from "@note/core/childRecord/components/LiaisonSection";

// 設定 › 連絡メモ。療育先などへの連絡メモの下書き(liaison-memo.md)を、子どもごとにオン・オフし、時刻などを決める。
export default function LiaisonSettingsPage() {
  const { session, loading: authLoading } = useAuth();
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const childrenAdmin = useChildrenAdmin(setErrorMessage);
  const reloadChildren = childrenAdmin.reload;
  const notificationAdmin = useNotificationSettings(session?.user.id, setErrorMessage);

  // 連絡メモをオンにしたら、この端末で下書きの通知を受け取れるようにする(Push の許可を求める)。
  // 通知に対応していない端末では何もしない(下書きは画面で見られる)。
  const setNotifyLiaisonMemo = notificationAdmin.setNotifyLiaisonMemo;
  const enableLiaisonNotification = useCallback(async () => {
    if (notificationAdmin.supported) await setNotifyLiaisonMemo(true);
  }, [notificationAdmin.supported, setNotifyLiaisonMemo]);

  useEffect(() => {
    if (authLoading) return;
    if (!session) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- 未ログイン確定後に一度だけローディング表示を止める後始末で、フェッチ自体は発生しない
      setLoading(false);
      return;
    }
    runAction(reloadChildren, "お子さまの取得に失敗しました", setErrorMessage).finally(() => setLoading(false));
  }, [authLoading, session, reloadChildren]);

  return (
    <SettingsPage title="連絡メモ" requireLogin signedIn={!!session} loading={authLoading || loading}>
      {errorMessage && <p role="alert" className="rounded-xl bg-[var(--danger-soft)] px-4 py-3 text-sm text-[var(--danger)]">{errorMessage}</p>}
      {session && (
        <LiaisonSection
          childList={childrenAdmin.children}
          currentUserId={session.user.id}
          onError={setErrorMessage}
          onEnabled={enableLiaisonNotification}
          memoHref="/memo"
        />
      )}
    </SettingsPage>
  );
}
