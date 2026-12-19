"use client";

import { useEffect, useState } from "react";
import { SettingsPage } from "@note/core/platform/components/SettingsMenu";
import { ChildrenSection } from "@note/core/family/components/group/ChildrenSection";
import { runAction } from "@note/core/family/group/runAction";
import { useChildrenAdmin } from "@note/core/family/group/useChildrenAdmin";
import { useAuth } from "@/lib/auth/AuthProvider";

// 設定 › お子さま。登録・名前の変更・削除(状態と操作は useChildrenAdmin、表示は ChildrenSection)。
export default function ChildrenSettingsPage() {
  const { session, loading: authLoading } = useAuth();
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const childrenAdmin = useChildrenAdmin(setErrorMessage);
  const reloadChildren = childrenAdmin.reload;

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
    <SettingsPage title="お子さま" requireLogin signedIn={!!session} loading={authLoading || loading}>
      {errorMessage && <p role="alert" className="rounded-xl bg-[var(--danger-soft)] px-4 py-3 text-sm text-[var(--danger)]">{errorMessage}</p>}
      {session && <ChildrenSection admin={childrenAdmin} />}
    </SettingsPage>
  );
}
